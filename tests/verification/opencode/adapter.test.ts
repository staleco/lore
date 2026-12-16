import { existsSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { cliProcess } from '../../helpers/cliProcess.ts';
import { candidate } from './adapter.ts';
import { PrivateTree } from './environment.ts';
import { fixtures } from './fixtures.ts';

function setup(collision = false) {
	const tree = new PrivateTree();
	// Tests deliberately invalidate ownership. Only the test knows it created the replacements.
	onTestFinished(() => rmSync(tree.root, { recursive: true, force: true }));
	const data = fixtures(tree, collision);
	return { ...data, adapter: candidate(tree) };
}

it('refuses apply without experimental opt-in even in an eligible disposable home', async () => {
	const { tree, env, adapter } = setup();
	const denied = await cliProcess(env.HOME, ['install', 'opencode', '--apply'], 'yes\n');
	expect(denied.code).toBe(1);
	expect(denied.stderr).toContain('Installation requires verified OpenCode V2');
	expect(existsSync(adapter.plugin)).toBe(false);
	tree.remove();
}, 20_000);

it('rejects a disabled same-name registration at preview without disturbing its bytes', () => {
	const { tree, adapter } = setup(true);
	expect(adapter.publish).toThrow(/registration/);
	expect(existsSync(adapter.plugin)).toBe(false);
	tree.remove();
});

it('refuses a redirected client parent before publication and cleanup', () => {
	const { tree, env, adapter, atlas } = setup();
	const client = join(env.XDG_CONFIG_HOME, 'opencode');
	renameSync(client, `${client}-saved`);
	symlinkSync(atlas.workspace, client);
	expect(adapter.publish).toThrow();
	expect(() => tree.remove()).toThrow();
	expect(existsSync(join(atlas.workspace, 'plugins'))).toBe(false);
});

it('leaves an identical replacement loader and its original receipt for recovery', () => {
	const { adapter, tree } = setup();
	adapter.publish();
	const original = `${adapter.plugin}.previous`;
	renameSync(adapter.plugin, original);
	writeFileSync(adapter.plugin, readFileSync(original), { mode: 0o600 });
	expect(adapter.restore).toThrow();
	expect(() => tree.remove()).toThrow();
	expect(readFileSync(adapter.plugin)).toEqual(readFileSync(original));
	expect(existsSync(adapter.receipt)).toBe(true);
});

it('preserves a changed setting and unknown files rather than deleting the disposable tree', () => {
	const { adapter, tree, settings } = setup();
	adapter.publish();
	const extra = join(tree.root, 'unexpected');
	writeFileSync(extra, 'other writer');
	writeFileSync(settings, 'new settings');
	expect(adapter.restore).toThrow();
	expect(() => tree.remove()).toThrow();
	expect(readFileSync(extra, 'utf8')).toBe('other writer');
	expect(readFileSync(settings, 'utf8')).toBe('new settings');
});
