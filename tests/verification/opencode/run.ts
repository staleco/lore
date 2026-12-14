import { candidate } from './adapter.ts';
import { PrivateTree } from './environment.ts';
import { checkHost, checkSessions } from './evidence.ts';
import { fixtures } from './fixtures.ts';
import { OVERALL_MS, supervisor } from './supervisor.ts';

type Step =
	| 'environment'
	| 'fixtures'
	| 'publication'
	| 'host'
	| 'sessions'
	| 'closure'
	| 'restoration'
	| 'cleanup';
type Outcome = 'not run' | 'pass' | 'fail';

function authorized(args: string[], env: NodeJS.ProcessEnv) {
	return (
		args.length === 2 &&
		args[0] === '--synthetic' &&
		args[1] === '--publish-and-restore' &&
		!Object.keys(env).some((key) =>
			/^OPENCODE_(SERVER|SERVICE|URL|DB|CONFIG|CLI_CONFIG)/i.test(key),
		)
	);
}

/** Return only fixed labels. Neither thrown values nor commands, paths or replies are reportable. */
function record() {
	const steps: Record<Step, Outcome> = {
		environment: 'not run',
		fixtures: 'not run',
		publication: 'not run',
		host: 'not run',
		sessions: 'not run',
		closure: 'not run',
		restoration: 'not run',
		cleanup: 'not run',
	};
	async function observe<T>(step: Step, operation: () => T | Promise<T>) {
		steps[step] = 'fail';
		const result = await operation();
		steps[step] = 'pass';
		return result;
	}
	return { steps, observe };
}

async function exercise(tree: PrivateTree, signal: AbortSignal, report: ReturnType<typeof record>) {
	const { observe } = report;
	const { data, adapter } = await observe('fixtures', () => ({
		data: fixtures(tree),
		adapter: candidate(tree),
	}));
	const children = supervisor(data.env, signal);
	try {
		signal.throwIfAborted();
		await observe('publication', adapter.publish);
		await observe('host', async () => {
			await checkHost(data, adapter.plugin, children);
			adapter.check();
		});
		await observe('sessions', () => checkSessions(data, children));
	} finally {
		await observe('closure', children.close);
		await observe('restoration', adapter.restore);
	}
}

/** Phase 6H has no live target. A flag or environment variable cannot assert host isolation. */
export async function verify(args: string[], env: NodeJS.ProcessEnv, cancellation: AbortSignal) {
	const report = record();
	const base = { mode: 'synthetic', live: 'blocked', steps: report.steps } as const;
	if (!authorized(args, env) || cancellation.aborted) return { ...base, outcome: 'refused' };
	const signal = AbortSignal.any([cancellation, AbortSignal.timeout(OVERALL_MS)]);
	const deadline = performance.now() + OVERALL_MS;
	try {
		const tree = await report.observe('environment', () => new PrivateTree());
		try {
			await exercise(tree, signal, report);
		} finally {
			if (report.steps.closure !== 'fail' && report.steps.restoration !== 'fail')
				await report.observe('cleanup', () => tree.remove());
		}
		if (!signal.aborted && performance.now() < deadline) return { ...base, outcome: 'pass' };
	} catch {
		// Only the stage outcomes cross this boundary, including after a recovery failure.
	}
	return { ...base, outcome: 'fail' };
}

if (import.meta.main) {
	const controller = new AbortController();
	const interrupt = () => controller.abort();
	process.on('SIGINT', interrupt);
	process.on('SIGTERM', interrupt);
	try {
		const result = await verify(process.argv.slice(2), process.env, controller.signal);
		process.stdout.write(`${JSON.stringify(result)}\n`);
		process.exitCode = result.outcome === 'pass' ? 0 : result.outcome === 'refused' ? 2 : 1;
	} finally {
		process.off('SIGINT', interrupt);
		process.off('SIGTERM', interrupt);
	}
}
