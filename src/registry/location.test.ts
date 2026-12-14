import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { openDirectory, registryDirectory } from './location.ts';

it('uses an explicit XDG directory or the developer home without a cwd fallback', () => {
	expect(registryDirectory('/custom', '/example')).toBe('/custom/lore');
	expect(registryDirectory('', '/example')).toBe('/example/.config/lore');
	expect(() => registryDirectory('relative', '/example')).toThrow();
	expect(() => registryDirectory('', 'relative')).toThrow();
});

it('does not initialize inside a checkout or through a linked parent', () => {
	const { home, config, directory } = syntheticRegistry();
	const other = syntheticRegistry();
	symlinkSync(other.home, config);
	expect(() => openDirectory(directory, true)).toThrow('Unsafe');
	expect(existsSync(join(other.home, 'lore'))).toBe(false);
	writeFileSync(join(home, '.git'), 'worktree marker');
	expect(() => openDirectory(join(home, 'elsewhere', 'lore'), true)).toThrow(
		'outside repositories',
	);
	expect(existsSync(join(home, 'elsewhere'))).toBe(false);
});

it('rejects an insecure parent or directory without changing its permissions', () => {
	const { config, directory } = syntheticRegistry();
	mkdirSync(config);
	chmodSync(config, 0o777);
	expect(() => openDirectory(directory, true)).toThrow('Unsafe');
	expect(existsSync(directory)).toBe(false);
	chmodSync(config, 0o700);
	mkdirSync(directory);
	chmodSync(directory, 0o755);
	expect(() => openDirectory(directory, true)).toThrow('Unsafe');
});
