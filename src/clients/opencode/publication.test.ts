import {
	existsSync,
	fsyncSync,
	linkSync,
	openSync,
	readFileSync,
	readdirSync,
	writeFileSync,
} from 'node:fs';
import { expect, it, vi } from 'vitest';
import { syntheticAdapter } from '../../../tests/helpers/syntheticClient.ts';
import { changeAdapter } from './installation.ts';

vi.mock(import('node:fs'), async (original) => {
	const fs = await original();
	return {
		...fs,
		fsyncSync: vi.fn(fs.fsyncSync),
		linkSync: vi.fn(fs.linkSync),
		openSync: vi.fn(fs.openSync),
	};
});

it('refuses a plugin edited after the restoration snapshot but before lock acquisition', async () => {
	const { directory, plugin, receipt, lock } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	const fs = await vi.importActual<{ openSync: typeof openSync }>('node:fs');
	vi.mocked(openSync).mockImplementation((path, flags, mode) => {
		if (path === lock) writeFileSync(plugin, 'intervening edit');
		return fs.openSync(path, flags, mode);
	});
	expect(() => changeAdapter(directory, 'restore', true)).toThrow('conflict');
	expect(readFileSync(plugin, 'utf8')).toBe('intervening edit');
	expect(existsSync(receipt)).toBe(true);
	expect(existsSync(lock)).toBe(false);
});

it('removes only its staging files after interruption and allows a retry', () => {
	const { directory, plugins, settings } = syntheticAdapter();
	vi.mocked(fsyncSync).mockImplementationOnce(() => {
		throw new Error('interrupted');
	});
	expect(() => changeAdapter(directory, 'install', true)).toThrow('interrupted');
	expect(existsSync(plugins)).toBe(false);
	expect(readdirSync(directory)).toEqual(['projects.json']);
	expect(readFileSync(settings.file, 'utf8')).toBe(settings.contents);
	expect(changeAdapter(directory, 'install', true)).toBe('added');
});

it('rejects an intervening settings edit before publishing the plugin', () => {
	const { directory, plugins, settings } = syntheticAdapter();
	vi.mocked(fsyncSync).mockImplementationOnce(() => writeFileSync(settings.file, 'new owner'));
	expect(() => changeAdapter(directory, 'install', true)).toThrow('conflict');
	expect(readFileSync(settings.file, 'utf8')).toBe('new owner');
	expect(existsSync(plugins)).toBe(false);
	expect(readdirSync(directory)).toEqual(['projects.json']);
});

it('leaves a competing creator intact and releases the unused receipt', async () => {
	const { directory, plugin, plugins } = syntheticAdapter();
	const fs = await vi.importActual<{ linkSync: typeof linkSync }>('node:fs');
	vi.mocked(linkSync).mockImplementation((from, to) => {
		if (to === plugin) writeFileSync(to, 'winner', { flag: 'wx' });
		fs.linkSync(from, to);
	});
	expect(() => changeAdapter(directory, 'install', true)).toThrow();
	expect(readFileSync(plugin, 'utf8')).toBe('winner');
	expect(readdirSync(plugins)).toEqual(['lore.ts']);
	expect(readdirSync(directory)).toEqual(['projects.json']);
});
