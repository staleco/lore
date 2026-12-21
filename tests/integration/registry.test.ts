import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

it('registers and extends a project in batches without disclosing conflicting paths', async () => {
	const { home, file } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	const web = join(home, 'web app');
	const api = join(home, 'api');
	mkdirSync(web);
	mkdirSync(api);
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	const add = ['project', 'add', 'atlas', '--config', atlas.policyPath, '--repo', atlas.base];
	const created = await cliProcess(home, [...add, `--repo=${web}`]);
	expect(created).toMatchObject({ code: 0, stderr: '' });
	expect(created.stdout).not.toContain(home);
	const before = readFileSync(file);
	const conflict = await cliProcess(home, [
		'project',
		'add',
		'other',
		'--config',
		other.policyPath,
		'--repo',
		api,
		'--repo',
		web,
	]);
	expect(conflict).toMatchObject({ code: 1, stdout: '' });
	expect(conflict.stderr).toContain('lore project show ID');
	expect(conflict.stderr).not.toMatch(/atlas|lore-home-|lore-project-/);
	expect(readFileSync(file)).toEqual(before);
	const extended = await cliProcess(home, ['link', 'atlas', '--repo', web, '--repo', api]);
	expect(extended).toMatchObject({ code: 0, stderr: '' });
	const list = await cliProcess(home, ['project', 'list']);
	expect(list.stdout).toMatch(/atlas\s+read-only\s+3/);
	expect(list.stdout).not.toContain('other');
}, 45_000);

it('persists a registration across CLI processes and unlinks only one checkout', async () => {
	const { home, file } = syntheticRegistry();
	const atlas = syntheticProject();
	const dashboard = syntheticProject('Meridian');
	const page = dashboard.seed('note.md', 'private sentinel');
	const settings = readFileSync(dashboard.policyPath);
	const run = async (...args: string[]) => {
		const result = await cliProcess(home, args);
		expect(result).toMatchObject({ code: 0, stderr: '' });
		return result.stdout;
	};
	await run('init', '--registry-only');
	await run('project', 'add', 'atlas', '--config', atlas.policyPath);
	await run('link', 'atlas', '--repo', atlas.base);
	await run('link', 'atlas', '--repo', dashboard.base);
	const before = statSync(file).ino;
	await run('init', '--registry-only');
	await run('link', 'atlas', '--repo', dashboard.base);
	expect(statSync(file).ino).toBe(before);
	expect(await run('project', 'list')).toMatch(/atlas\s+read-only\s+2/);
	await run('unlink', '--repo', dashboard.base);
	const details = await run('project', 'show', 'atlas');
	expect(details).toContain(atlas.policyPath);
	expect(details).toContain(atlas.docsRoot);
	expect(details).toContain('Repositories: 1');
	expect(details).not.toContain(dashboard.base);
	expect(readFileSync(page, 'utf8')).toBe('private sentinel');
	expect(readFileSync(dashboard.policyPath)).toEqual(settings);
	expect(readdirSync(dashboard.base).sort()).toEqual(['docs', 'settings']);
}, 45_000);

it('distinguishes usage, initialization and recovery failures without leaking input', async () => {
	const { home, file, directory } = syntheticRegistry();
	const usage = await cliProcess(home, ['status', '--project', 'bad/path']);
	expect(usage).toMatchObject({ code: 2, stdout: '' });
	expect(usage.stderr).not.toContain('bad/path');
	const missing = await cliProcess(home, ['status', '--project', 'atlas']);
	expect(missing.code).toBe(1);
	expect(missing.stderr).toContain('lore init');
	expect(existsSync(directory)).toBe(false);
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	const unknown = await cliProcess(home, ['status', '--project', 'atlas']);
	expect(unknown.code).toBe(1);
	expect(unknown.stderr).toContain('project list');
	writeFileSync(file, '{"schemaVersion":99,"private":"sentinel"}');
	const failed = await cliProcess(home, ['init', '--registry-only']);
	expect(failed).toMatchObject({ code: 1, stdout: '' });
	expect(failed.stderr).toContain('Unsupported');
	expect(failed.stderr).not.toContain('sentinel');
	expect(readFileSync(file, 'utf8')).toContain('sentinel');
}, 15_000);

it('preserves every successful concurrent update and permits retry after lock contention', async () => {
	const { home, directory } = syntheticRegistry();
	const atlas = syntheticProject();
	const other = syntheticProject('Meridian');
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	const commands = [
		['project', 'add', 'atlas', '--config', atlas.policyPath],
		['project', 'add', 'meridian', '--config', other.policyPath],
	];
	const results = await Promise.all(commands.map((args) => cliProcess(home, args)));
	expect(results.some((result) => result.code === 0)).toBe(true);
	for (const [index, result] of results.entries()) {
		if (result.code === 0) continue;
		expect(result.stderr).toContain('locked');
		const args = commands[index];
		if (!args) throw new Error('Missing fixture command.');
		expect((await cliProcess(home, args)).code).toBe(0);
	}
	const listed = await cliProcess(home, ['project', 'list']);
	expect(listed.stdout).toMatch(/atlas[\s\S]+meridian/);
	expect(readdirSync(directory)).toEqual(['projects.json']);
}, 15_000);
