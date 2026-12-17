import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { platformPackageName, resolveTuiBinary } from './resolveBinary.ts';

const dirs: string[] = [];

function tempDir() {
	const dir = mkdtempSync(join(tmpdir(), 'lore-tui-resolve-'));
	dirs.push(dir);
	return dir;
}

function writeExecutable(filePath: string) {
	writeFileSync(filePath, '#!/bin/sh\nexit 0\n', 'utf8');
	chmodSync(filePath, 0o755);
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('platformPackageName', () => {
	it('maps supported darwin and linux architectures', () => {
		expect(platformPackageName('darwin', 'arm64')).toBe('@staleco/lore-tui-darwin-arm64');
		expect(platformPackageName('darwin', 'x64')).toBe('@staleco/lore-tui-darwin-x64');
		expect(platformPackageName('linux', 'arm64')).toBe('@staleco/lore-tui-linux-arm64');
		expect(platformPackageName('linux', 'x64')).toBe('@staleco/lore-tui-linux-x64');
	});

	it('returns undefined for unsupported platforms', () => {
		expect(platformPackageName('win32', 'x64')).toBeUndefined();
		expect(platformPackageName('freebsd', 'x64')).toBeUndefined();
	});
});

describe('resolveTuiBinary', () => {
	it('prefers an installed executable platform package over a local build', () => {
		const root = tempDir();
		const pkgBin = join(root, 'pkg-bin');
		const localDir = join(root, 'bin');
		mkdirSync(localDir, { recursive: true });
		writeExecutable(pkgBin);
		writeExecutable(join(localDir, 'lore-tui'));

		const resolved = resolveTuiBinary({
			platform: 'darwin',
			arch: 'x64',
			packageRoot: root,
			resolvePackage: (specifier) => {
				expect(specifier).toBe('@staleco/lore-tui-darwin-x64/bin/lore-tui');
				return pkgBin;
			},
		});
		expect(resolved).toEqual({ path: pkgBin, source: 'platform-package' });
	});

	it('falls back to a local executable build when no platform package is installed', () => {
		const root = tempDir();
		const localDir = join(root, 'bin');
		mkdirSync(localDir, { recursive: true });
		const localBin = join(localDir, 'lore-tui');
		writeExecutable(localBin);

		const resolved = resolveTuiBinary({
			platform: 'darwin',
			arch: 'x64',
			packageRoot: root,
			resolvePackage: () => {
				throw new Error('MODULE_NOT_FOUND');
			},
		});
		expect(resolved).toEqual({ path: localBin, source: 'local-build' });
	});

	it('rejects symlinks and non-executable files', () => {
		const root = tempDir();
		const localDir = join(root, 'bin');
		mkdirSync(localDir, { recursive: true });
		const target = join(root, 'real-bin');
		writeExecutable(target);
		symlinkSync(target, join(localDir, 'lore-tui'));

		expect(
			resolveTuiBinary({
				platform: 'linux',
				arch: 'x64',
				packageRoot: root,
				resolvePackage: () => {
					throw new Error('MODULE_NOT_FOUND');
				},
			}),
		).toBeUndefined();

		rmSync(join(localDir, 'lore-tui'));
		writeFileSync(join(localDir, 'lore-tui'), 'not-executable', 'utf8');
		chmodSync(join(localDir, 'lore-tui'), 0o644);
		expect(
			resolveTuiBinary({
				platform: 'linux',
				arch: 'x64',
				packageRoot: root,
				resolvePackage: () => {
					throw new Error('MODULE_NOT_FOUND');
				},
			}),
		).toBeUndefined();
	});
});
