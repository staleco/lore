import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { PrivateTree } from './environment.ts';
import { checkPair, type SessionStage } from './evidence.ts';
import { fixtures, type Target } from './fixtures.ts';
import { SANDBOX } from './native.ts';
import { stderrIssue } from './nativeDiagnostics.ts';
import { prepareMcp } from './nativeLaunch.ts';
import type { ServiceSteps } from './serviceSession.ts';
import { superviseLeaves } from './supervisor.ts';

const STDERR_PREFIX_BYTES = 512;
export type McpStage = 'sources' | 'launch' | SessionStage | 'fixtures' | 'pass';
type Progress = Pick<ServiceSteps, 'phase' | 'closure' | 'issue'> & {
	controls: ServiceSteps['closure'];
	mcp?: McpStage;
};

/** Exercise only the two supervisor-built workspace commands, once per target. */
export async function mcpTrial(tree: PrivateTree, steps: Progress, signal: AbortSignal) {
	steps.mcp = 'sources';
	const data = fixtures(tree);
	const launch = prepareMcp(data);
	tree.check();
	launch.verify();
	const children = superviseLeaves(signal, 2, (target: Target) => {
		const args = launch.args.get(target);
		assert(args);
		launch.args.delete(target);
		const child = spawn(SANDBOX, args, { env: data.env, cwd: launch.cwd, stdio: 'pipe' });
		steps.closure = 'fail';
		child.stderr.once('data', (chunk: Buffer) => {
			steps.issue ??= stderrIssue(chunk.subarray(0, STDERR_PREFIX_BYTES));
		});
		return child;
	});
	steps.phase = 'startup';
	steps.mcp = 'launch';
	steps.controls = 'fail';
	try {
		await checkPair(data, children.start, (stage) => {
			steps.phase = stage === 'finish' ? 'shutdown' : 'exchange';
			steps.mcp = stage;
		});
	} finally {
		await children.close();
		if (steps.closure === 'fail') steps.closure = 'pass';
	}
	signal.throwIfAborted();
	steps.mcp = 'sources';
	launch.verify();
	steps.mcp = 'fixtures';
	tree.check();
	steps.controls = 'pass';
	steps.mcp = 'pass';
}
