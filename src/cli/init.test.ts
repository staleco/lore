import {
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { loadPolicy } from '../policy/loadPolicy.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry, readRegistry } from '../registry/storage.ts';
import { runInit } from './init.ts';
import { runPolicy } from './policy.ts';
import { run } from './run.ts';

vi.mock(import('node:fs'), async (original) => {
	const fs = await original();
	return { ...fs, linkSync: vi.fn(fs.linkSync) };
});

function fixture() {
	const registry = syntheticRegistry();
	const cwd = join(registry.home, 'atlas checkout');
	mkdirSync(cwd);
	return {
		...registry,
		cwd,
		docs: join(cwd, 'docs'),
		policyPath: join(cwd, 'lore.config.json'),
		init: () => runInit(registry.directory, false, cwd),
	};
}

async function invoke({ home, config, cwd }: ReturnType<typeof fixture>, ...args: string[]) {
	vi.stubEnv('HOME', home);
	vi.stubEnv('XDG_CONFIG_HOME', config);
	const current = vi.spyOn(process, 'cwd').mockReturnValue(cwd);
	try {
		return await run(['init', ...args], Readable.from([]), new AbortController().signal);
	} finally {
		current.mockRestore();
		vi.unstubAllEnvs();
	}
}

it('creates a usable starter in the invocation directory without granting workspace access', async () => {
	const project = fixture();
	const { home, directory, cwd, docs, policyPath, init } = project;
	const result = await invoke(project);
	expect(result).toMatchObject({ code: 0, stderr: '' });
	expect(result.stdout).toContain('lore project add');
	expect(result.stdout).not.toContain(home);
	expect(readRegistry(directory)).toMatchObject({ projects: [], repositories: [] });
	expect(readdirSync(cwd).sort()).toEqual(['docs', 'lore.config.json']);
	expect(readdirSync(docs)).toEqual([]);
	const template = runPolicy({ action: 'template', docsRoot: './docs', bucketSize: null });
	expect(readFileSync(policyPath, 'utf8')).toBe(template.stdout);
	expect(loadPolicy(policyPath).docsRoot).toBe(docs);
	expect(runPolicy({ action: 'check', policyPath }).code).toBe(0);
	addProject(directory, { id: 'atlas', policyPath, repositories: [cwd] });
	const before = statSync(policyPath).ino;
	expect(init().code).toBe(0);
	expect(statSync(policyPath).ino).toBe(before);
	expect(readRegistry(directory).repositories).toEqual([{ projectId: 'atlas', path: cwd }]);
});

it('keeps registry-only initialization independent of the working directory', async () => {
	const project = fixture();
	const result = await invoke(project, '--registry-only');
	expect(result).toEqual({ code: 0, stdout: 'Registry initialized.\n', stderr: '' });
	expect(readRegistry(project.directory).projects).toEqual([]);
	expect(readdirSync(project.cwd)).toEqual([]);
});

it('preserves existing documents and never replaces a custom policy or creates its root', () => {
	const { cwd, docs, policyPath, init } = fixture();
	mkdirSync(docs);
	const page = join(docs, 'guide.md');
	writeFileSync(page, '# Existing');
	expect(init().code).toBe(0);
	expect(readFileSync(page, 'utf8')).toBe('# Existing');
	renameSync(docs, join(cwd, 'notes'));
	const custom = runPolicy({ action: 'template', docsRoot: './manual', bucketSize: 25 }).stdout;
	writeFileSync(policyPath, custom);
	expect(init().code).toBe(0);
	expect(readFileSync(policyPath, 'utf8')).toBe(custom);
	expect(readdirSync(cwd).sort()).toEqual(['lore.config.json', 'notes']);
});

it('creates a missing default root but refuses to replace missing registered project data', () => {
	const { directory, docs, policyPath, init } = fixture();
	const policy = runPolicy({ action: 'template', docsRoot: './docs', bucketSize: 25 }).stdout;
	writeFileSync(policyPath, policy);
	expect(init().code).toBe(0);
	expect(readFileSync(policyPath, 'utf8')).toBe(policy);
	addProject(directory, { id: 'atlas', policyPath });
	renameSync(docs, `${docs}.saved`);
	expect(init().code).toBe(1);
	expect(existsSync(docs)).toBe(false);
	renameSync(`${docs}.saved`, docs);
	renameSync(policyPath, `${policyPath}.saved`);
	expect(init().code).toBe(1);
	expect(existsSync(policyPath)).toBe(false);
});

it.each(['policy link', 'docs link', 'policy directory', 'docs file', 'invalid policy'])(
	'rejects %s before writing either tree',
	(kind) => {
		const { cwd, docs, policyPath, home, directory, init } = fixture();
		if (kind === 'policy link') symlinkSync(join(home, 'missing'), policyPath);
		if (kind === 'docs link') symlinkSync(home, docs);
		if (kind === 'policy directory') mkdirSync(policyPath);
		if (kind === 'docs file') writeFileSync(docs, 'sentinel');
		if (kind === 'invalid policy') writeFileSync(policyPath, 'sentinel');
		const before = readdirSync(cwd);
		const result = init();
		expect(result).toMatchObject({ code: 1, stdout: '' });
		expect(result.stderr).not.toContain(home);
		expect(readdirSync(cwd)).toEqual(before);
		expect(existsSync(directory)).toBe(false);
		if (kind === 'docs file') expect(readFileSync(docs, 'utf8')).toBe('sentinel');
		if (kind === 'invalid policy') expect(readFileSync(policyPath, 'utf8')).toBe('sentinel');
	},
);

it('keeps a competing policy and cleans up only its own staging file', async () => {
	const { directory, cwd, policyPath, init } = fixture();
	initializeRegistry(directory);
	const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
	vi.mocked(linkSync).mockImplementationOnce((temp, target) => {
		writeFileSync(target, 'winner', { flag: 'wx' });
		fs.linkSync(temp, target);
	});
	expect(init()).toMatchObject({ code: 1, stdout: '' });
	expect(readFileSync(policyPath, 'utf8')).toBe('winner');
	expect(readdirSync(cwd).sort()).toEqual(['docs', 'lore.config.json']);
});

it('leaves the project untouched on registry failure or overlapping storage', () => {
	const { directory, cwd, file, init } = fixture();
	expect(runInit(join(cwd, 'registry'), false, cwd).code).toBe(1);
	initializeRegistry(directory);
	writeFileSync(file, 'malformed');
	expect(init().code).toBe(1);
	expect(readFileSync(file, 'utf8')).toBe('malformed');
	expect(readdirSync(cwd)).toEqual([]);
});
