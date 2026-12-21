import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	renameSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const TARGET = resolve(ROOT, manifest.bin.lore);
const CHILD_TIMEOUT_MS = 15_000;
const OUTPUT_BYTES = 32 * 1024;

/** Only the disposable bin and the running Node are available for command and shebang lookup. */
function fixture() {
	const registry = syntheticRegistry();
	const { home } = registry;
	const bin = join(home, '.local', 'bin');
	const link = join(bin, 'lore');
	const receipt = join(bin, '.lore-link.json');
	const cwd = join(home, 'unrelated directory');
	mkdirSync(cwd);
	const env = { HOME: home, PATH: [bin, dirname(process.execPath)].join(delimiter) };
	function run(command: 'install' | 'uninstall' | 'lore', ...args: string[]) {
		const cli = command === 'lore';
		if (cli) expect(readlinkSync(link)).toBe(TARGET);
		const argv = cli ? args : [join(ROOT, 'scripts', `${command}.ts`), ...args];
		const result = spawnSync(cli ? 'lore' : process.execPath, argv, {
			cwd,
			env,
			encoding: 'utf8',
			timeout: CHILD_TIMEOUT_MS,
			killSignal: 'SIGKILL',
			maxBuffer: OUTPUT_BYTES,
		});
		if (result.error || result.signal) throw new Error('CLI child did not exit normally.');
		expect(result.stderr).not.toContain(home);
		if (result.status !== 0) {
			expect(result.stdout).toBe('');
			expect(result.stderr).not.toBe('');
		} else if (!cli) expect(result.stderr).toBe('');
		return { code: result.status, stdout: result.stdout, stderr: result.stderr };
	}
	return { ...registry, bin, link, receipt, run };
}

it('previews without creating storage and rejects invalid consent before changing anything', () => {
	const { home, run } = fixture();
	const before = readdirSync(home);
	const preview = run('install');
	expect(preview.code).toBe(0);
	expect(preview.stdout).toContain('--apply');
	expect(run('uninstall', '--apply').code).toBe(0);
	expect(run('install', '--apply', '--apply').code).toBe(2);
	expect(run('install', '--apply', '--dest', home).code).toBe(2);
	expect(readdirSync(home)).toEqual(before);
});

it('installs once and runs the checkout through PATH outside the repository', () => {
	const { bin, link, receipt, config, run } = fixture();
	expect(run('install', '--apply').code).toBe(0);
	expect(readlinkSync(link)).toBe(TARGET);
	expect(lstatSync(receipt).mode & 0o777).toBe(0o600);
	const original = lstatSync(link).ino;
	const proof = lstatSync(receipt).ino;
	expect(run('install', '--apply').code).toBe(0);
	expect(lstatSync(link).ino).toBe(original);
	expect(lstatSync(receipt).ino).toBe(proof);
	expect(run('lore', 'version')).toEqual({
		code: 0,
		stdout: `lore ${manifest.version}\n`,
		stderr: '',
	});
	for (const command of ['status', 'doctor']) {
		const result = run('lore', command);
		expect(result.code).toBe(0);
		expect(result.stdout).toContain('Local installation: available');
		expect(result.stderr).toContain('WARN: Project binding: unspecified');
	}
	expect(existsSync(config)).toBe(false);
	expect(readdirSync(bin).sort()).toEqual(['.lore-link.json', 'lore']);
}, 30_000);

it('removes only its own link and receipt, preserving registered projects and other commands', () => {
	const { bin, link, receipt, file, run } = fixture();
	const atlas = syntheticProject();
	const note = atlas.seed('hello.md', 'Atlas sentinel');
	mkdirSync(bin, { recursive: true, mode: 0o700 });
	const other = join(bin, 'other');
	writeFileSync(other, 'unrelated');
	expect(run('install', '--apply').code).toBe(0);
	expect(run('lore', 'init', '--registry-only').code).toBe(0);
	expect(run('lore', 'project', 'add', 'atlas', '--config', atlas.policyPath).code).toBe(0);
	expect(run('lore', 'link', 'atlas', '--repo', atlas.base).code).toBe(0);
	const status = run('lore', 'status', '--workspace', atlas.base);
	expect(status).toMatchObject({ code: 0, stderr: '' });
	expect(status.stdout).toContain('Project: atlas');
	const before = readFileSync(file);
	const proof = readFileSync(receipt);
	expect(run('uninstall').code).toBe(0);
	expect(readlinkSync(link)).toBe(TARGET);
	expect(readFileSync(receipt)).toEqual(proof);
	expect(run('uninstall', '--apply').code).toBe(0);
	expect(run('uninstall', '--apply').code).toBe(0);
	expect(readdirSync(bin)).toEqual(['other']);
	expect(readFileSync(other, 'utf8')).toBe('unrelated');
	expect(readFileSync(file)).toEqual(before);
	expect(readFileSync(note, 'utf8')).toBe('Atlas sentinel');
}, 30_000);

it.each(['executable', 'broken link', 'manual link'])('leaves an existing %s alone', (kind) => {
	const { home, bin, link, run } = fixture();
	mkdirSync(bin, { recursive: true, mode: 0o700 });
	if (kind === 'executable') writeFileSync(link, 'private command', { mode: 0o700 });
	else symlinkSync(kind === 'manual link' ? TARGET : join(home, 'missing'), link);
	const before = lstatSync(link).ino;
	expect(run('install', '--apply').code).toBe(1);
	expect(run('uninstall', '--apply').code).toBe(1);
	expect(lstatSync(link).ino).toBe(before);
	expect(readdirSync(bin)).toEqual(['lore']);
	if (kind === 'executable') expect(readFileSync(link, 'utf8')).toBe('private command');
});

it('refuses a replacement link even when it points to the same checkout', () => {
	const { link, receipt, run } = fixture();
	expect(run('install', '--apply').code).toBe(0);
	const before = readFileSync(receipt);
	renameSync(link, `${link}.original`);
	symlinkSync(TARGET, link);
	expect(run('uninstall', '--apply').code).toBe(1);
	expect(readlinkSync(link)).toBe(TARGET);
	expect(readFileSync(receipt)).toEqual(before);
});

it('preserves an edited receipt and refuses to adopt the link', () => {
	const { link, receipt, run } = fixture();
	expect(run('install', '--apply').code).toBe(0);
	writeFileSync(receipt, 'changed');
	expect(run('install', '--apply').code).toBe(1);
	expect(run('uninstall', '--apply').code).toBe(1);
	expect(readlinkSync(link)).toBe(TARGET);
	expect(readFileSync(receipt, 'utf8')).toBe('changed');
});

it('does not clear an abandoned lock or publish alongside it', () => {
	const { bin, run } = fixture();
	mkdirSync(bin, { recursive: true, mode: 0o700 });
	const lock = join(bin, '.lore-link.lock');
	writeFileSync(lock, 'in use');
	expect(run('install', '--apply').code).toBe(1);
	expect(readFileSync(lock, 'utf8')).toBe('in use');
	expect(readdirSync(bin)).toEqual(['.lore-link.lock']);
});

it('rejects redirected, shared and repository-owned destinations before creating bin', () => {
	const { home, bin, run } = fixture();
	const local = dirname(bin);
	const other = join(home, 'other');
	mkdirSync(other);
	symlinkSync(other, local);
	expect(run('install', '--apply').code).toBe(1);
	expect(readdirSync(other)).toEqual([]);
	renameSync(local, `${local}.alias`);
	mkdirSync(local);
	chmodSync(local, 0o777);
	expect(run('install', '--apply').code).toBe(1);
	expect(readdirSync(local)).toEqual([]);
	chmodSync(local, 0o700);
	writeFileSync(join(local, '.git'), 'worktree');
	expect(run('install', '--apply').code).toBe(1);
	expect(readdirSync(local)).toEqual(['.git']);
});

it('writes reboot-safe v2 receipts and accepts legacy v1 receipts across shifted st_dev', () => {
	const { bin, link, receipt, run } = fixture();
	expect(run('install', '--apply').code).toBe(0);
	const v2 = JSON.parse(readFileSync(receipt, 'utf8')) as Record<string, unknown>;
	expect(v2.version).toBe(2);
	expect(String(v2.link).split(':')).toHaveLength(2);
	expect(String(v2.bin).split(':')).toHaveLength(2);

	const linkStats = lstatSync(link, { bigint: true });
	const binStats = lstatSync(bin, { bigint: true });
	const shiftedDev = (linkStats.dev + 9n).toString();
	const legacy = `${JSON.stringify({
		version: 1,
		link: `${shiftedDev}:${linkStats.ino}:${linkStats.birthtimeNs}`,
		changed: String(linkStats.ctimeNs),
		bin: `${shiftedDev}:${binStats.ino}:${binStats.birthtimeNs}`,
	})}\n`;
	writeFileSync(receipt, legacy, { mode: 0o600 });
	chmodSync(receipt, 0o600);

	expect(run('install', '--apply').code).toBe(0);
	expect(run('uninstall', '--apply').code).toBe(0);
	expect(existsSync(link)).toBe(false);
	expect(existsSync(receipt)).toBe(false);
});

it('rejects tampered legacy v1 CLI link receipts with mismatched st_dev', () => {
	const { bin, link, receipt, run } = fixture();
	expect(run('install', '--apply').code).toBe(0);
	const linkStats = lstatSync(link, { bigint: true });
	const binStats = lstatSync(bin, { bigint: true });
	const tampered = `${JSON.stringify({
		version: 1,
		link: `${linkStats.dev + 1n}:${linkStats.ino}:${linkStats.birthtimeNs}`,
		changed: String(linkStats.ctimeNs),
		bin: `${linkStats.dev + 2n}:${binStats.ino}:${binStats.birthtimeNs}`,
	})}\n`;
	writeFileSync(receipt, tampered, { mode: 0o600 });
	chmodSync(receipt, 0o600);

	expect(run('uninstall', '--apply').code).toBe(1);
	expect(readlinkSync(link)).toBe(TARGET);
});
