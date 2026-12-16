import { existsSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it, onTestFinished, vi } from 'vitest';
import { MCP_ENTRYPOINT } from '../../../src/diagnostics/installation.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { handleMessage } from '../../../src/mcp/protocol.ts';
import { bindServer } from '../../../src/mcp/startup.ts';
import type { McpContext } from '../../../src/mcp/types.ts';
import { boundary } from './boundary.ts';
import { MCP_FILES } from './checkoutProfile.ts';
import { PrivateTree } from './environment.ts';
import { helper } from './observerHost.ts';
import { checkReadOnlyProfile } from './profileAssertions.ts';

const FLAGS = ['--native-boundary', '--mcp-sessions-experiment'];
const ROOT = join(import.meta.dirname, '../../..');
type Options = { cwd: string; env: Record<string, string>; stdio: string };
const spawn = vi.hoisted(() =>
	vi.fn<(file: string, args: string[], options: Options) => unknown>(),
);
vi.mock('node:child_process', () => ({ spawn }));
vi.mock('./native.ts', () => ({ eligible: () => true, SANDBOX: '/usr/bin/sandbox-exec' }));

type Fault =
	| 'none'
	| 'catalog'
	| 'mixed'
	| 'read'
	| 'write'
	| 'edit'
	| 'stderr'
	| 'launch'
	| 'cancel'
	| 'silent'
	| 'changed';

function dispatch(context: McpContext, request: Record<string, unknown>, fault: Fault) {
	if (fault === 'mixed' && request.method === 'tools/list') {
		const foreign = { name: 'decisions', docCount: 1, description: null };
		const categories = () => [...context.categories(), foreign];
		return handleMessage({ ...context, categories }, request);
	}
	return handleMessage(context, request);
}

/** Use Lore's real dispatcher on synthetic policy files without starting the native sandbox. */
function peer(root: string, project: string, fault: Fault, events: string[]) {
	const child = Object.assign(helper(), { stdin: new PassThrough() });
	const policy = join(root, project, 'settings/policy.json');
	const context = bindServer(['--config', policy, '--read-only']);
	child.kill.mockImplementation(() => {
		if (fault !== 'silent') queueMicrotask(() => child.emit('close', null, 'SIGKILL'));
		return true;
	});
	child.stdin.on('data', (bytes: Buffer) => {
		for (const line of bytes.toString().trimEnd().split('\n')) {
			const request: unknown = JSON.parse(line);
			if (!isRecord(request)) throw new Error('Invalid request.');
			const name = isRecord(request.params) && request.params.name;
			const method = typeof name === 'string' ? name : String(request.method);
			events.push(`${project}:${method}`);
			if (fault === 'cancel' || fault === 'silent') continue;
			const response = dispatch(context, request, fault);
			if (!response) continue;
			const reply = override(response.id, fault) ?? response;
			queueMicrotask(() => child.stdout.write(`${JSON.stringify(reply)}\n`));
		}
	});
	child.stdin.once('finish', () => {
		if (fault === 'changed') writeFileSync(join(root, project, 'docs/common.md'), 'unexpected');
		child.emit('close', 0, null);
	});
	return child;
}

function override(id: unknown, fault: Fault) {
	if (fault === 'catalog' && id === 3) return { jsonrpc: '2.0', id, result: { tools: [] } };
	let text: string;
	if (fault === 'read' && id === 5) text = JSON.stringify({ content: 'atlas-only' });
	else if ((fault === 'write' && id === 6) || (fault === 'edit' && id === 7)) text = 'unexpected';
	else return;
	return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } };
}

function setup(fault: Fault = 'none') {
	const cancel = new AbortController();
	const events: string[] = [];
	const children: ReturnType<typeof peer>[] = [];
	const check = vi.spyOn(PrivateTree.prototype, 'check');
	function root() {
		const instance = check.mock.contexts.at(-1);
		if (!(instance instanceof PrivateTree)) throw new Error('Expected a private tree.');
		return instance.root;
	}
	spawn.mockReset().mockImplementation((_file, args) => {
		if (fault === 'launch' && children.length) throw new Error('private');
		const project = basename(dirname(args.at(-2) ?? ''));
		if (project !== 'atlas' && project !== 'meridian') throw new Error('Unknown workspace.');
		const child = peer(root(), project, project === 'atlas' ? 'none' : fault, events);
		children.push(child);
		if (fault === 'stderr' && project === 'meridian') {
			queueMicrotask(() =>
				child.stderr.write('Error: EPERM: operation not permitted, open private'),
			);
		}
		return child;
	});
	onTestFinished(() => {
		if (check.mock.calls.length) rmSync(root(), { recursive: true, force: true });
	});
	const run = (flags = FLAGS, env = {}) => boundary(flags, env, cancel.signal);
	return { run, children, cancel, root, events };
}

it('requires exact consent and refuses overrides before launching either server', async () => {
	const { run } = setup();
	for (const args of [FLAGS.slice(1), [...FLAGS, '--live'], [...FLAGS, '--workspace', '/other']]) {
		expect((await run(args)).outcome).toBe('refused');
	}
	expect((await run(FLAGS, { NODE_OPTIONS: 'private' })).outcome).toBe('refused');
	expect(spawn).not.toHaveBeenCalled();
});

function checkGrants(args: string[], root: string, project: string) {
	const { reads, metadata } = checkReadOnlyProfile(args, root);
	expect(metadata).toContain(join(root, project, 'src/.git'));
	expect(metadata).toContain(join(root, project, '.git'));
	const other = project === 'atlas' ? 'meridian' : 'atlas';
	expect(args.join('\n')).not.toContain(join(root, other));
	expect(args.join('\n')).not.toContain(join(root, 'home/.config/opencode'));
	const docs = join(root, project, 'docs');
	const category = project === 'atlas' ? 'decisions' : 'records';
	const file = project === 'atlas' ? '0001-example.md' : '001-example.md';
	const expected = [
		...MCP_FILES.map((name) => join(ROOT, name)),
		join(root, 'home/cwd'),
		join(root, 'home/.config/lore/projects.json'),
		join(root, project, 'settings/policy.json'),
		docs,
		join(docs, category),
		join(docs, category, file),
		join(docs, 'common.md'),
	];
	expect(reads.sort()).toEqual(expected.sort());
}

function checkLaunches(root: string) {
	const home = join(root, 'home');
	expect(readdirSync(join(home, 'cwd'))).toEqual([]);
	for (const [index, [file, args, options]] of spawn.mock.calls.entries()) {
		const project = index === 0 ? 'atlas' : 'meridian';
		expect(file).toBe('/usr/bin/sandbox-exec');
		expect(args.slice(args.indexOf('-p') + 2)).toEqual([
			realpathSync.native(process.execPath),
			MCP_ENTRYPOINT,
			'--workspace',
			join(root, project, 'src'),
			'--read-only',
		]);
		expect(options).toMatchObject({
			cwd: join(home, 'cwd'),
			env: { HOME: home, XDG_CONFIG_HOME: join(home, '.config') },
			stdio: 'pipe',
		});
		expect(options.env).not.toHaveProperty('PRIVATE');
		checkGrants(args, root, project);
	}
}

it('keeps two exact sandboxed launches open through discovery, reads and both denials', async () => {
	const { run, root, events, children } = setup();
	const pending = run(FLAGS, { PRIVATE: 'secret' });
	expect(children).toHaveLength(2);
	checkLaunches(root());
	expect(await pending).toMatchObject({
		outcome: 'pass',
		live: 'blocked',
		steps: {
			trial: 'mcp',
			phase: 'shutdown',
			mcp: 'pass',
			controls: 'pass',
			closure: 'pass',
			cleanup: 'pass',
		},
	});
	expect(events.slice(0, 2)).toEqual(['atlas:initialize', 'meridian:initialize']);
	expect(events.indexOf('meridian:describe_docs')).toBeLessThan(events.indexOf('atlas:read_doc'));
	for (const name of ['tools/list', 'describe_docs', 'read_doc', 'write_doc', 'edit_doc']) {
		expect(events).toContain(`atlas:${name}`);
		expect(events).toContain(`meridian:${name}`);
	}
	expect(existsSync(root())).toBe(false);
});

it.each([
	['launch', 'launch'],
	['catalog', 'initialize'],
	['mixed', 'initialize'],
	['read', 'read'],
	['write', 'mutations'],
	['edit', 'mutations'],
	['changed', 'fixtures'],
] as const)('rejects a %s failure and preserves private state', async (fault, stage) => {
	const { run, children, root } = setup(fault);
	const report = await run();
	expect(report).toMatchObject({
		outcome: 'fail',
		steps: { mcp: stage, controls: 'fail', closure: 'pass', cleanup: 'not run' },
	});
	expect(children).toHaveLength(fault === 'launch' ? 1 : 2);
	if (fault !== 'changed') {
		for (const child of children) expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
	}
	expect(existsSync(root())).toBe(true);
	expect(JSON.stringify(report)).not.toContain(root());
	expect(JSON.stringify(report)).not.toMatch(/private|atlas-only|meridian-only|unexpected/);
});

it('reports only the fixed stderr classification and stops both servers', async () => {
	const { run, children } = setup('stderr');
	const report = await run();
	expect(report).toMatchObject({ outcome: 'fail', steps: { issue: 'node-open', closure: 'pass' } });
	expect(JSON.stringify(report)).not.toContain('private');
	for (const child of children) expect(child.kill).toHaveBeenCalledOnce();
});

it.each(['cancel', 'silent'] as const)('requires both closures on %s', async (fault) => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const { run, cancel, children, root } = setup(fault);
	const pending = run();
	if (fault === 'cancel') cancel.abort();
	else await vi.advanceTimersByTimeAsync(7_001);
	const closure = fault === 'cancel' ? 'pass' : 'fail';
	expect(await pending).toMatchObject({ outcome: 'fail', steps: { closure, cleanup: 'not run' } });
	for (const child of children) expect(child.kill).toHaveBeenCalledOnce();
	expect(existsSync(root())).toBe(true);
});
