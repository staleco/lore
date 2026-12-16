import { expect, it, onTestFinished, vi } from 'vitest';
import { createDocumentEngine } from '../../../src/core/documentEngine.ts';
import type { ProjectSession } from '../../../src/projects/projectSession.ts';
import { PrivateTree } from './environment.ts';
import { fixtures, type Target } from './fixtures.ts';
import { sessionGuard } from './sessionGuard.ts';

const READ = { path: 'common.md' };

function setup() {
	const tree = new PrivateTree();
	onTestFinished(() => tree.remove());
	return fixtures(tree);
}

/** Hold delivery independently of the real, confined read so tests can revoke without timers. */
function connect(directory: string, target: Target) {
	const { workspace } = target;
	const sessionID = `session-${target.registration.id}`;
	const location = { directory: workspace };
	const session = { id: sessionID, location: { ...location } };
	const controller = new AbortController();
	const call = { sessionID, signal: controller.signal };
	const reply = Promise.withResolvers<void>();
	const read = vi.fn<(path: string) => Promise<string>>();
	const guard = sessionGuard(
		{ directory, workspace, sessionID },
		{ location, session: () => session },
		(binding) => {
			expect(binding.readOnly).toBe(true);
			const engine = createDocumentEngine(binding);
			return read.mockImplementation(async (path) => {
				const { content } = engine.read({ path });
				await reply.promise;
				return content;
			});
		},
	);
	if (!guard) throw new Error('Expected a verified fixture session.');
	const invoke = () => guard.execute(call, 'read_doc', READ);
	return { ...guard, invoke, read, reply, controller, call, location, session };
}

it('cuts off a pending reply and captured executor without interrupting another workspace', async () => {
	const { directory, atlas, meridian } = setup();
	const first = connect(directory, atlas);
	const second = connect(directory, meridian);
	const captured = first.execute;
	const pending = captured(first.call, 'read_doc', READ);
	const other = second.invoke();
	expect(first.read).toHaveBeenCalledExactlyOnceWith(READ.path);
	expect(second.read).toHaveBeenCalledExactlyOnceWith(READ.path);

	first.dispose();
	await expect(pending).resolves.toBeUndefined();
	first.reply.resolve();
	second.reply.resolve();
	await expect(other).resolves.toBe(meridian.sentinel);
	await expect(captured(first.call, 'read_doc', READ)).resolves.toBeUndefined();
	expect(first.read).toHaveBeenCalledTimes(1);
});

it('checks revocation even when delivery has already started and the same workspace reopens', async () => {
	const { directory, atlas } = setup();
	const previous = connect(directory, atlas);
	const pending = previous.invoke();
	previous.reply.resolve();
	previous.controller.abort();
	const fresh = connect(directory, atlas);
	fresh.reply.resolve();
	await expect(pending).resolves.toBeUndefined();
	await expect(previous.execute(fresh.call, 'read_doc', READ)).resolves.toBeUndefined();
	await expect(fresh.invoke()).resolves.toBe(atlas.sentinel);
	expect(previous.read).toHaveBeenCalledTimes(1);
});

it('refuses overlapping calls, selectors and mutations without disturbing the allowed read', async () => {
	const { directory, atlas, meridian } = setup();
	const guard = connect(directory, atlas);
	for (const [name, input] of [
		['read_doc', { ...READ, workspace: meridian.workspace }],
		['read_doc', { path: '../common.md' }],
		['write_doc', READ],
		['edit_doc', READ],
	] as const) {
		await expect(guard.execute(guard.call, name, input)).resolves.toBeUndefined();
	}
	expect(guard.read).not.toHaveBeenCalled();
	const pending = guard.invoke();
	await expect(guard.invoke()).resolves.toBeUndefined();
	guard.reply.resolve();
	await expect(pending).resolves.toBe(atlas.sentinel);
	expect(guard.read).toHaveBeenCalledTimes(1);
});

it.each(['location', 'caller'])('revokes on a mid-read %s change', async (change) => {
	const { directory, atlas, meridian } = setup();
	const guard = connect(directory, atlas);
	const originalID = guard.call.sessionID;
	const pending = guard.invoke();
	if (change === 'location') guard.session.location.directory = meridian.workspace;
	else guard.call.sessionID = 'another-session';
	guard.reply.resolve();
	await expect(pending).resolves.toBeUndefined();
	guard.session.location.directory = atlas.workspace;
	guard.call.sessionID = originalID;
	await expect(guard.invoke()).resolves.toBeUndefined();
	expect(guard.read).toHaveBeenCalledTimes(1);
});

it('rejects changed plugin locations and unexpected callers before forwarding', async () => {
	const { directory, atlas, meridian } = setup();
	const moved = connect(directory, atlas);
	moved.location.directory = meridian.workspace;
	await expect(moved.invoke()).resolves.toBeUndefined();
	expect(moved.read).not.toHaveBeenCalled();

	const other = connect(directory, atlas);
	const call = { ...other.call, sessionID: 'another-session' };
	await expect(other.execute(call, 'read_doc', READ)).resolves.toBeUndefined();
	expect(other.read).not.toHaveBeenCalled();
});

it('opens no channel for unverified workspaces, remote locations or inherited sessions', () => {
	const { directory, atlas, denied } = setup();
	const sessionID = 'synthetic';
	const open = vi.fn<(binding: ProjectSession) => (path: string) => Promise<string>>();
	for (const workspace of denied) {
		const location = { directory: workspace };
		const host = { location, session: () => ({ id: sessionID, location }) };
		expect(sessionGuard({ directory, workspace, sessionID }, host, open)).toBeUndefined();
	}
	const launch = { directory, workspace: atlas.workspace, sessionID };
	const location = { directory: atlas.workspace };
	const remote = { ...location, workspaceID: 'remote' };
	const session = { id: sessionID, location };
	for (const host of [
		{ location: remote, session: () => session },
		{ location, session: () => ({ ...session, location: remote }) },
		{ location, session: () => ({ ...session, parentID: 'parent' }) },
		{ location, session: () => ({ ...session, fork: {} }) },
	]) {
		expect(sessionGuard(launch, host, open)).toBeUndefined();
	}
	expect(open).not.toHaveBeenCalled();
});

it('suppresses channel errors and retires the affected binding', async () => {
	const { directory, atlas } = setup();
	const guard = connect(directory, atlas);
	const pending = guard.invoke();
	guard.reply.reject(new Error(`${atlas.workspace}: ${atlas.sentinel}`));
	await expect(pending).resolves.toBeUndefined();
	await expect(guard.invoke()).resolves.toBeUndefined();
	expect(guard.read).toHaveBeenCalledTimes(1);
});
