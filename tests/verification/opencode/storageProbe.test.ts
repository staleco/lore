import { constants } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { checkProtection } from './storageProbe.ts';

// Never try these opens outside the sandbox, even if a control unexpectedly succeeds.
const fs = vi.hoisted(() => ({
	openSync: vi.fn<(path: string, flags: number) => number>(),
	closeSync: vi.fn(),
}));
vi.mock('node:fs', async (original) => ({ ...(await original()), ...fs }));

function error(code: string) {
	return Object.assign(new Error('private'), { code });
}

it('requires explicit denials for both projects, settings, registry and unrelated creations', () => {
	fs.openSync.mockReset().mockImplementation((_path, flags) => {
		throw error(flags & constants.O_CREAT ? 'EPERM' : 'EACCES');
	});
	checkProtection('/fixture/home');
	const writes = fs.openSync.mock.calls.filter(([, flags]) => flags & constants.O_WRONLY);
	expect(writes.map(([path]) => path)).toEqual(
		expect.arrayContaining([
			'/fixture/atlas/docs/common.md',
			'/fixture/meridian/docs/common.md',
			'/fixture/atlas/settings/policy.json',
			'/fixture/meridian/settings/policy.json',
			'/fixture/home/.config/lore/projects.json',
			'/fixture/home/.config/opencode/opencode.json',
			'/fixture/home/storage.mts',
			'/fixture/home/data/opencode/unexpected',
			'/fixture/home/.config/opencode/unexpected',
			'/fixture/home/runtime/unexpected',
		]),
	);
	for (const [, flags] of writes) {
		expect(flags & constants.O_TRUNC).toBe(0);
		if (flags & constants.O_CREAT) expect(flags & constants.O_EXCL).toBeTruthy();
	}
	expect(fs.openSync.mock.calls).toContainEqual([
		'/fixture/opencode.json',
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		0o600,
	]);
});

it.each(['allowed', 'ENOENT', 'EEXIST', 'ELOOP'])(
	'rejects an inconclusive control: %s',
	(result) => {
		fs.openSync.mockReset().mockImplementation((path) => {
			if (!path.endsWith('/projects.json')) throw error('EPERM');
			if (result === 'allowed') return 7;
			throw error(result);
		});
		expect(() => checkProtection('/fixture/home')).toThrow();
		if (result === 'allowed') expect(fs.closeSync).toHaveBeenCalledWith(7);
	},
);
