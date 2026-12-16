import type { Readable, Writable } from 'node:stream';
import { PrivateTree } from './environment.ts';

const WINDOW_MS = 15 * 60_000;
const INTERRUPTS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

interface Terminal {
	input: Readable & { isTTY?: boolean };
	output: Writable & { isTTY?: boolean };
}

interface Trial {
	readonly flag: string;
	prepare(tree: PrivateTree): string;
}

/** Only a single confirmation from the owning terminal releases the fixtures. */
async function finished({ input, output }: Terminal, signal: AbortSignal, instructions: string) {
	const answer = Promise.withResolvers<boolean>();
	const until = performance.now() + WINDOW_MS;
	const stop = () => answer.resolve(false);
	const timer = setTimeout(stop, WINDOW_MS);
	function confirm(chunk: Buffer) {
		answer.resolve(Buffer.isBuffer(chunk) && /^done\r?\n$/.test(chunk.toString('latin1')));
	}
	try {
		signal.throwIfAborted();
		signal.addEventListener('abort', stop, { once: true });
		input.once('end', stop).once('close', stop).once('error', stop);
		output.once('error', stop).once('close', stop);
		output.write(instructions);
		output.write('Within 15 minutes, confirm closure by typing done and pressing Enter.\n');
		input.once('data', confirm);
		return (await answer.promise) && !signal.aborted && performance.now() < until;
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort', stop);
		input.pause();
		input.off('data', confirm).off('end', stop).off('close', stop).off('error', stop);
		output.off('error', stop).off('close', stop);
	}
}

function cleanup(tree: PrivateTree | undefined, outcome: 'removed' | 'failed') {
	try {
		tree?.remove();
		return outcome;
	} catch {
		return 'retained' as const;
	}
}

/** Keep the original inventory in this process. Never accept a target or a cleanup path. */
export async function runTrial(
	trial: Trial,
	args: string[],
	terminal: Terminal,
	signal: AbortSignal,
) {
	if (args.length !== 1 || args[0] !== trial.flag || signal.aborted) return 'refused';
	if (!terminal.input.isTTY || !terminal.output.isTTY) return 'refused';
	let tree: PrivateTree | undefined;
	let instructions: string;
	try {
		tree = new PrivateTree();
		instructions = trial.prepare(tree);
	} catch {
		return cleanup(tree, 'failed');
	}
	const confirmed = await finished(terminal, signal, instructions).catch(() => false);
	if (!confirmed || signal.aborted) return 'retained';
	return cleanup(tree, 'removed');
}

export async function main(trial: Trial) {
	const controller = new AbortController();
	const interrupt = () => controller.abort();
	for (const signal of INTERRUPTS) process.on(signal, interrupt);
	try {
		const terminal = { input: process.stdin, output: process.stdout };
		const result = await runTrial(trial, process.argv.slice(2), terminal, controller.signal);
		if (result === 'removed') process.stdout.write('Synthetic fixtures removed.\n');
		else {
			const messages = {
				refused: `Run from an interactive terminal with ${trial.flag} only.`,
				failed: 'Cannot prepare synthetic fixtures. Check temporary storage.',
				retained: 'Cleanup unconfirmed. Inspect the trial privately before removing anything.',
			};
			process.stderr.write(`${messages[result]}\n`);
			process.exitCode = result === 'refused' ? 2 : 1;
		}
	} finally {
		for (const signal of INTERRUPTS) process.off(signal, interrupt);
	}
}
