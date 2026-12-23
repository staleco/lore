import { createHash } from 'node:crypto';
import {
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { assert, expect, it, onTestFinished, vi } from 'vitest';
import root from '../../package.json' with { type: 'json' };
import {
	packageManifest,
	PackagingError,
	stagePackage,
	verifyPackage,
} from '../../scripts/release/npmPackage.ts';
import { projectToken } from '../../src/telemetry/config.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

const CLI = 'src/cli/main.js';
const MCP = 'src/mcp/server.js';
const SHEBANG = '#!/usr/bin/env node\n';

function fixture() {
	const { home } = syntheticRegistry();
	const source = join(home, 'source checkout');
	const compiled = join(home, 'compiler output');
	const stage = join(home, 'package');
	mkdirSync(stage);
	function put(base: string, path: string, contents: string) {
		const target = join(base, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, contents);
	}
	for (const bin of [CLI, MCP]) {
		put(source, bin.replace('.js', '.ts'), SHEBANG);
		put(compiled, bin, SHEBANG);
	}
	put(source, 'scripts/release/npm-readme.md', 'Packaged guide');
	put(source, 'LICENSE', 'License');
	put(source, 'NOTICE', 'Notice');
	put(compiled, 'package.json', '{"scripts":{"install":"unwanted"}}');
	put(compiled, 'lore.config.json', 'private');
	const files = [CLI, MCP, 'package.json'];
	const prepare = (paths = files, token?: string) => {
		const listing = paths.map((path) => `TSFILE: ${join(compiled, path)}\n`).join('');
		return stagePackage({ rootDir: source, compiled, stage, listing }, token);
	};
	return { home, source, compiled, stage, files, prepare };
}

it('stages only standalone runtime files and generates a dependency-free Intel Mac manifest', () => {
	vi.stubEnv('POSTHOG_PROJECT_TOKEN', `phc_${'a'.repeat(44)}`);
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	const { stage, prepare } = fixture();
	const inventory = prepare();
	expect(inventory.size).toBe(6);
	expect(readdirSync(stage).sort()).toEqual([
		'LICENSE',
		'NOTICE',
		'README.md',
		'package.json',
		'src',
	]);
	expect(readFileSync(join(stage, 'README.md'), 'utf8')).toBe('Packaged guide');
	expect(JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8'))).toEqual({
		name: '@staleco/lore',
		version: root.version,
		description: root.description,
		repository: { type: 'git', url: 'git+https://github.com/staleco/lore.git' },
		license: 'Apache-2.0',
		type: 'module',
		engines: { node: root.engines.node },
		os: ['darwin'],
		cpu: ['x64'],
		bin: { lore: CLI, 'lore-mcp': MCP },
	});
	for (const bin of [CLI, MCP]) expect(statSync(join(stage, bin)).mode & 0o777).toBe(0o755);
});

it('includes only the explicit release destination and leaves the installed package opted out', () => {
	const { stage, prepare, files } = fixture();
	expect(packageManifest('')).not.toHaveProperty('posthogProjectToken');
	const token = `phc_${'b'.repeat(44)}`;
	const inventory = prepare(files, token);
	const bytes = readFileSync(join(stage, 'package.json'));
	expect(inventory.get('package.json')).toBe(bytes.length);
	const manifest = JSON.parse(bytes.toString('utf8'));
	expect(manifest.posthogProjectToken).toBe(token);
	expect(projectToken({}, manifest)).toBeUndefined();
	expect(projectToken({ POSTHOG_TELEMETRY: '1' }, manifest)).toBe(token);
});

it('rejects personal keys and malformed release tokens before staging, without echoing them', () => {
	const { stage, prepare, files } = fixture();
	for (const value of [`phx_${'a'.repeat(44)}`, 'phc_short', `phc_${'b'.repeat(44)}\nextra`]) {
		try {
			prepare(files, value);
			assert.fail('Expected a packaging error.');
		} catch (error) {
			assert(error instanceof PackagingError);
			expect(error.message).toContain('POSTHOG_PROJECT_TOKEN');
			expect(error.message).not.toContain(value);
		}
	}
	expect(readdirSync(stage)).toEqual([]);
});

it('rejects missing or non-executable entrypoints and unexpected compiler output', () => {
	const { prepare, files, compiled } = fixture();
	expect(() => prepare([CLI])).toThrow('Missing package executable');
	for (const path of [
		'../escape.js',
		'src/cli/main.test.js',
		'src/main.js.map',
		'scripts/run.js',
		MCP,
	]) {
		expect(() => prepare([...files, path])).toThrow('Unexpected runtime output');
	}
	writeFileSync(join(compiled, CLI), 'export {};');
	expect(() => prepare()).toThrow('Node entrypoint');
});

it.each(['source', 'compiled'] as const)('refuses linked %s files', (kind) => {
	const setup = fixture();
	const path = join(setup[kind], kind === 'source' ? 'src/cli/main.ts' : CLI);
	renameSync(path, `${path}.other`);
	symlinkSync(`${path}.other`, path);
	expect(() => setup.prepare()).toThrow();
	expect(readdirSync(setup.stage)).toEqual([]);
});

it('checks the npm inventory and integrity against the exact bytes before reporting success', () => {
	const { home, prepare } = fixture();
	const inventory = prepare();
	const bytes = Buffer.from('synthetic archive bytes');
	const filename = `staleco-lore-${root.version}.tgz`;
	writeFileSync(join(home, filename), bytes);
	const files = Array.from(inventory, ([path, size]) => ({
		path,
		size,
		mode: path === CLI || path === MCP ? 0o755 : 0o644,
	}));
	const report = {
		name: root.name,
		version: root.version,
		filename,
		files,
		size: bytes.length,
		entryCount: files.length,
		bundled: [],
		integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
	};
	const verify = (changes: object) => verifyPackage(home, [{ ...report, ...changes }], inventory);
	expect(verify({})).toMatchObject({ filename, bytes });
	for (const changes of [
		{ filename: '../other.tgz' },
		{ bundled: ['unwanted'] },
		{ files: files.slice(1) },
		{ files: files.with(0, { path: 'lore.config.json', size: 10, mode: 0o644 }) },
		{ files: files.with(0, { path: MCP, size: SHEBANG.length, mode: 0o755 }) },
		{ files: files.with(0, { path: CLI, size: SHEBANG.length, mode: 0o644 }) },
	]) {
		expect(() => verify(changes)).toThrow();
	}
	writeFileSync(join(home, filename), Buffer.alloc(bytes.length));
	expect(() => verify({})).toThrow('integrity');
});
