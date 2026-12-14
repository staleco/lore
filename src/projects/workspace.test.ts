import { mkdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { selectWorkspace } from './workspace.ts';

function layout() {
	const { home } = syntheticRegistry();
	const app = join(home, 'app');
	const nested = join(app, 'src', 'nested');
	mkdirSync(nested, { recursive: true });
	const parent = { path: app, projectId: 'atlas' };
	const child = { path: nested, projectId: 'meridian' };
	return { home, app, nested, parent, child };
}

it('supports unmarked links and ordinary aliases but never matches a sibling prefix', () => {
	const { home, app, nested, parent } = layout();
	const alias = join(home, 'alias');
	symlinkSync(app, alias);
	const sibling = join(home, 'app-private');
	mkdirSync(sibling);
	expect(selectWorkspace(join(alias, 'src', 'nested'), [parent]).id).toBe('atlas');
	expect(selectWorkspace(nested, [parent]).id).toBe('atlas');
	expect(() => selectWorkspace(sibling, [parent])).toThrow('No project linked');
});

it.each(['directory', 'file'])('stops at a nested .git %s even without a link', (kind) => {
	const { nested, parent, child } = layout();
	const marker = join(nested, '.git');
	if (kind === 'directory') mkdirSync(marker);
	else writeFileSync(marker, 'gitdir: ../../.git/worktrees/child');
	const source = join(nested, 'src');
	mkdirSync(source);
	expect(() => selectWorkspace(source, [parent])).toThrow('No project linked');
	expect(selectWorkspace(source, [parent, child]).id).toBe('meridian');
});

it('rejects competing project IDs in either order but accepts redundant same-project links', () => {
	const { nested, parent, child } = layout();
	for (const entries of [
		[parent, child],
		[child, parent],
	]) {
		expect(() => selectWorkspace(nested, entries)).toThrow('Conflicting workspace');
	}
	const same = { ...child, projectId: parent.projectId };
	expect(selectWorkspace(nested, [parent, same]).id).toBe('atlas');
});

it('denies linked markers, Git internals, missing paths and excessive depth', () => {
	const { app, nested, parent } = layout();
	const deep = join(app, ...Array<string>(129).fill('d'));
	mkdirSync(deep, { recursive: true });
	symlinkSync(join(app, 'absent'), join(nested, '.git'));
	for (const path of [deep, nested, join(app, '.git'), join(app, 'missing'), `${app}/src/..`]) {
		expect(() => selectWorkspace(path, [parent])).toThrow();
	}
});

it('does not treat a replaced mapped directory as an alias for another project', () => {
	const { home, app, parent } = layout();
	const other = join(home, 'other');
	renameSync(app, other);
	symlinkSync(other, app);
	const links = [parent, { path: other, projectId: 'meridian' }];
	expect(() => selectWorkspace(join(app, 'src'), links)).toThrow('resolves elsewhere');
	const alias = join(home, 'alias');
	symlinkSync(home, alias);
	expect(() => selectWorkspace(join(alias, 'app', 'src'), links)).toThrow('resolves elsewhere');
	expect(selectWorkspace(join(alias, 'other', 'src'), links).id).toBe('meridian');
	expect(selectWorkspace(other, links).id).toBe('meridian');
});

it('rejects a shortcut that would bypass an unlinked nested checkout', () => {
	const { home, app, nested, parent } = layout();
	mkdirSync(join(nested, '.git'));
	const shortcut = join(nested, 'shortcut');
	symlinkSync(app, shortcut);
	expect(() => selectWorkspace(shortcut, [parent])).toThrow('No project linked');
	const alias = join(home, 'alias');
	symlinkSync(app, alias);
	expect(() => selectWorkspace(join(alias, 'src', 'nested', 'shortcut'), [parent])).toThrow(
		'No project linked',
	);
});
