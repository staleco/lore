import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { addProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import { initialize, object, workspaceProcess } from '../helpers/mcpProcess.ts';
import { syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

function fixture() {
	const { home, directory } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	atlas.seed('guide.md', '---\ntitle: Guide\nstatus: active\n---\nSECRET BODY TEXT.\n');
	atlas.seed('private/excluded.md', 'EXCLUDED SECRET TEXT.\n');
	initializeRegistry(directory);
	addProject(directory, {
		id: 'atlas',
		policyPath: atlas.policyPath,
		repositories: [atlas.base],
	});
	return { home, directory, atlas };
}

async function skillList(home: string) {
	const listed = await cliProcess(home, ['skill', 'list', '--json']);
	expect(listed.code).toBe(0);
	expect(listed.stderr).toBe('');
	const body = JSON.parse(listed.stdout) as { skills: { name: string; summary: string }[] };
	return body.skills;
}

function promptText(result: Record<string, unknown>): string {
	expect(Object.keys(result).sort()).toEqual(['description', 'messages']);
	expect(Array.isArray(result.messages)).toBe(true);
	const messages = result.messages as Record<string, unknown>[];
	expect(messages).toHaveLength(1);
	const message = object(messages[0]);
	expect(Object.keys(message).sort()).toEqual(['content', 'role']);
	expect(message.role).toBe('user');
	const content = object(message.content);
	expect(Object.keys(content).sort()).toEqual(['text', 'type']);
	expect(content.type).toBe('text');
	if (typeof content.text !== 'string') throw new Error('Expected prompt text.');
	return content.text;
}

it('keeps CLI and MCP skill listing parity and freezes prompt descriptors', async () => {
	const { home, atlas } = fixture();
	const skills = await skillList(home);
	const server = workspaceProcess(home, atlas.base);
	try {
		await initialize(server);
		const result = await server.request('prompts/list');
		expect(Object.keys(result)).toEqual(['prompts']);
		const prompts = result.prompts as Record<string, unknown>[];
		expect(prompts.map((prompt) => prompt.name)).toEqual(skills.map((skill) => skill.name));
		for (const [index, prompt] of prompts.entries()) {
			expect(Object.keys(prompt).sort()).toEqual(['arguments', 'description', 'name']);
			expect(prompt.description).toBe(skills[index]?.summary);
			const args = prompt.arguments as Record<string, unknown>[];
			expect(args).toHaveLength(1);
			expect(Object.keys(args[0] ?? {}).sort()).toEqual(['description', 'name', 'required']);
			expect(args[0]).toMatchObject({ name: 'focus', required: false });
			expect(typeof args[0]?.description).toBe('string');
		}
	} finally {
		expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	}
}, 30_000);

it('keeps bound CLI prompts equal to MCP prompts/get without leaking excluded content', async () => {
	const { home, atlas } = fixture();
	const skills = await skillList(home);
	const summaries = new Map(skills.map((skill) => [skill.name, skill.summary]));
	const cases = [
		{ name: 'onboard', focus: undefined },
		{ name: 'learn', focus: 'idempotency' },
		{ name: 'review', focus: 'staged' },
	];
	const cliPrompts = new Map<string, string>();
	for (const { name, focus } of cases) {
		const argv = ['skill', 'show', name, '--project', 'atlas'];
		if (focus !== undefined) argv.push('--focus', focus);
		const cli = await cliProcess(home, argv);
		expect(cli.code, argv.join(' ')).toBe(0);
		expect(cli.stderr, argv.join(' ')).toBe('');
		expect(cli.stdout).not.toContain('SECRET BODY TEXT');
		expect(cli.stdout).not.toContain('EXCLUDED SECRET TEXT');
		expect(cli.stdout).not.toContain(atlas.base);
		cliPrompts.set(name, cli.stdout);
	}

	const server = workspaceProcess(home, atlas.base);
	try {
		await initialize(server);
		for (const { name, focus } of cases) {
			const result = await server.request('prompts/get', {
				name,
				...(focus !== undefined && { arguments: { focus } }),
			});
			expect(result.description).toBe(summaries.get(name));
			expect(promptText(result)).toBe(cliPrompts.get(name));
		}
	} finally {
		expect(await server.finish()).toEqual({ code: 0, stderr: '' });
	}
}, 60_000);

it('keeps MCP prompt reads stateless when local learning progress exists', async () => {
	const { home, directory, atlas } = fixture();
	const baseline = await cliProcess(home, ['skill', 'show', 'learn', '--project', 'atlas']);
	expect(baseline.code).toBe(0);

	const beforeServer = workspaceProcess(home, atlas.base);
	let before: Record<string, unknown>;
	try {
		await initialize(beforeServer);
		before = await beforeServer.request('prompts/get', { name: 'learn' });
		expect(promptText(before)).toBe(baseline.stdout);
		expect(existsSync(join(directory, 'progress'))).toBe(false);
	} finally {
		expect(await beforeServer.finish()).toEqual({ code: 0, stderr: '' });
	}

	const recorded = await cliProcess(home, [
		'skill',
		'progress',
		'record',
		'idempotency',
		'--project',
		'atlas',
		'--status',
		'in-progress',
		'--notes',
		'Checked ADR 0001',
	]);
	expect(recorded.code).toBe(0);
	const progressFile = join(directory, 'progress', 'atlas.json');
	const progressBytes = readFileSync(progressFile, 'utf8');

	const withProgress = await cliProcess(home, ['skill', 'show', 'learn', '--project', 'atlas']);
	expect(withProgress.code).toBe(0);
	expect(withProgress.stdout).toContain('## Saved learning progress (local, developer-owned)');
	expect(withProgress.stdout).toContain('idempotency');
	expect(withProgress.stdout).not.toBe(baseline.stdout);

	const afterServer = workspaceProcess(home, atlas.base);
	try {
		await initialize(afterServer);
		const after = await afterServer.request('prompts/get', { name: 'learn' });
		expect(after).toEqual(before);
		expect(readFileSync(progressFile, 'utf8')).toBe(progressBytes);
	} finally {
		expect(await afterServer.finish()).toEqual({ code: 0, stderr: '' });
	}
}, 60_000);
