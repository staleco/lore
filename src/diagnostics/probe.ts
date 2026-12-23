import { isUtf8 } from 'node:buffer';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { MCP_ENTRYPOINT } from './installation.ts';
import { INITIALIZE, ProbeFailure, ProbeProtocol } from './probeProtocol.ts';
import type { ProbeBinding, ProbeEvidence, ProbeIssue } from './types.ts';

const TIMEOUT_MS = 5000;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

interface ProbeOptions {
	readonly signal?: AbortSignal;
	readonly timeoutMs?: number;
	/** Internal test seam. Production always uses the checkout-relative entrypoint. */
	readonly entrypoint?: string;
}

function launch(binding: ProbeBinding, entrypoint: string) {
	const args = [entrypoint, '--config', binding.policyPath, '--read-only'];
	if (binding.docsRoot) args.push('--root', binding.docsRoot);
	// A bundled token would otherwise count this internal probe as a user session.
	return spawn(process.execPath, args, { env: { POSTHOG_TELEMETRY: '0' }, stdio: 'pipe' });
}

// One aggregate budget across all replies, including partial lines and unexpected output.
function responses(child: ChildProcessWithoutNullStreams, protocol: ProbeProtocol) {
	const bytes = Buffer.alloc(MAX_OUTPUT_BYTES);
	let start = 0;
	let end = 0;
	function append(chunk: Buffer) {
		if (chunk.length > bytes.length - end) throw new ProbeFailure('oversize');
		chunk.copy(bytes, end);
		let newline = chunk.indexOf(0x0a);
		while (newline !== -1) {
			const line = bytes.subarray(start, end + newline);
			if (!isUtf8(line)) throw new ProbeFailure('protocol');
			const next = protocol.receive(line.toString());
			if (next) child.stdin.write(next);
			else child.stdin.end();
			start = end + newline + 1;
			newline = chunk.indexOf(0x0a, newline + 1);
		}
		end += chunk.length;
	}
	return { append, incomplete: () => start !== end };
}

function abortIssue(signal: AbortSignal): ProbeIssue {
	return signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError'
		? 'timeout'
		: 'interrupted';
}

function observe(child: ChildProcessWithoutNullStreams, signal: AbortSignal) {
	const protocol = new ProbeProtocol();
	const output = responses(child, protocol);
	return new Promise<ProbeEvidence>((resolve) => {
		let issue: ProbeIssue | undefined;
		function stop(reason: ProbeIssue) {
			if (issue) return;
			issue = reason;
			child.kill('SIGKILL');
		}
		const abort = () => stop(abortIssue(signal));
		child.once('error', () => stop('launch'));
		child.stdin.on('error', () => stop('exit'));
		child.stdout.on('error', () => stop('exit'));
		child.stderr.on('error', () => stop('exit'));
		child.stderr.on('data', () => stop('launch'));
		child.stdout.on('data', (chunk: Buffer) => {
			if (issue) return;
			try {
				output.append(chunk);
			} catch (cause) {
				stop(cause instanceof ProbeFailure ? cause.issue : 'protocol');
			}
		});
		child.once('close', (code) => {
			signal.removeEventListener('abort', abort);
			if (code !== 0) issue ??= 'exit';
			if (output.incomplete()) issue ??= 'protocol';
			resolve(protocol.finish(issue));
		});
		signal.addEventListener('abort', abort, { once: true });
		if (signal.aborted) abort();
		else child.stdin.write(INITIALIZE);
	});
}

/** Launch only this installation's restricted server. Always wait for process and stream closure. */
export async function probe(
	binding: ProbeBinding,
	options: ProbeOptions = {},
): Promise<ProbeEvidence> {
	const timeout = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
	const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
	if (signal.aborted) return { state: 'failed', issue: 'interrupted' };
	try {
		return await observe(launch(binding, options.entrypoint ?? MCP_ENTRYPOINT), signal);
	} catch {
		return { state: 'failed', issue: 'launch' };
	}
}
