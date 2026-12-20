import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syntheticPolicy } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry } from '../registry/storage.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { runSkill, skillArguments } from './skill.ts';

function seedProject(
	root: string,
	name: 'Atlas' | 'Meridian',
	convention: string,
	bucketSize: number | null,
) {
	const docsRoot = join(root, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	mkdirSync(join(docsRoot, 'private'), { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	const adr =
		bucketSize === null
			? { directory: 'decisions', digits: 4, bucketSize: null }
			: { directory: 'decisions', digits: 4, bucketSize, firstBucketStartsAtZero: true };
	const policy = {
		...syntheticPolicy(name),
		docsRoot: './docs',
		excludedPaths: ['private'],
		adr,
		categories: { decisions: `${name} architecture decisions.` },
		conventions: [convention],
	};
	writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
	writeFileSync(
		join(docsRoot, 'decisions', '0001-start.md'),
		`---\ntitle: ${name} Start\n---\n${name} SECRET BODY SENTINEL.\n`,
	);
	writeFileSync(join(docsRoot, 'private', 'excluded.md'), `${name} EXCLUDED SENTINEL.\n`);
	return {
		base: realpathSync.native(root),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

describe('skillArguments', () => {
	it('accepts list, show, and optional --workspace or --project selectors', () => {
		expect(parseCommand(['skill', 'list'])).toEqual({
			name: 'skill',
			command: { action: 'list' },
		});
		expect(skillArguments(['show', 'onboard'])).toEqual({ action: 'show', skill: 'onboard' });
		expect(skillArguments(['show', 'learn', '--project', 'atlas'])).toEqual({
			action: 'show',
			skill: 'learn',
			project: 'atlas',
		});
		expect(skillArguments(['show', 'review', '--workspace', '/example/atlas'])).toEqual({
			action: 'show',
			skill: 'review',
			workspace: '/example/atlas',
		});
		expect(skillArguments(['show', 'review', '--focus', ' staged ', '--project', 'atlas'])).toEqual(
			{
				action: 'show',
				skill: 'review',
				project: 'atlas',
				focus: 'staged',
			},
		);
	});

	it('rejects unknown skills, extra args, relative paths, invalid focus, and conflicting selectors', () => {
		for (const bad of [
			[],
			['list', 'extra'],
			['show'],
			['show', 'unknown'],
			['show', '--project', 'atlas'],
			['show', 'review', '--workspace', 'relative/path'],
			['show', 'review', '--workspace', '/example/.git'],
			['show', 'review', '--workspace', '/example/atlas', '--project', 'atlas'],
			['show', 'review', '--focus', '   '],
			['show', 'review', '--focus', 'x'.repeat(201)],
			['show', 'review', '--read-write'],
		]) {
			expect(() => skillArguments(bad), bad.join(' ')).toThrow(UsageError);
		}
	});
});

describe('runSkill', () => {
	it('lists and shows portable skills without requiring a registry or project', () => {
		const listed = runSkill({ action: 'list' }, { directory: '/nonexistent/lore' });
		expect(listed.code).toBe(0);
		expect(listed.stderr).toBe('');
		expect(listed.stdout).toContain('onboard');
		expect(listed.stdout).toContain('learn');
		expect(listed.stdout).toContain('review');

		for (const skill of ['onboard', 'learn', 'review'] as const) {
			const shown = runSkill({ action: 'show', skill }, { directory: '/nonexistent/lore' });
			expect(shown.code).toBe(0);
			expect(shown.stderr).toBe('');
			expect(shown.stdout).toContain(`/${skill}`);
			expect(shown.stdout).toContain('Access and safety rules');
			expect(shown.stdout).not.toContain('Requested focus');
			expect(shown.stdout).not.toContain('Bound project context');
		}

		const focused = runSkill(
			{ action: 'show', skill: 'learn', focus: 'idempotency\u001b[31m' },
			{ directory: '/nonexistent/lore' },
		);
		expect(focused.code).toBe(0);
		expect(focused.stdout).toContain('## Requested focus');
		expect(focused.stdout).toContain('- idempotency\uFFFD[31m');
		expect(focused.stdout).not.toContain('\u001b');
	});

	it('fails closed on unlinked workspaces or unknown projects without disclosing metadata', () => {
		const { directory, file, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'), 'Atlas', 'Atlas rule.', null);
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		const unlinked = join(home, 'unlinked');
		mkdirSync(unlinked, { recursive: true });
		const before = statSync(file).ino;

		for (const command of [
			{ action: 'show', skill: 'onboard', workspace: unlinked } as const,
			{ action: 'show', skill: 'review', project: 'missing' } as const,
		]) {
			const res = runSkill(command, { directory });
			expect(res.code).toBe(1);
			expect(res.stdout).toBe('');
			expect(res.stderr).not.toContain('Atlas');
			expect(res.stderr).not.toContain(home);
		}
		expect(statSync(file).ino).toBe(before);
	});

	it('isolates bound project context across concurrent projects without leaking bodies or paths', () => {
		const { directory, file, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'), 'Atlas', 'Use Atlas queues.', 25);
		const meridian = seedProject(join(home, 'meridian'), 'Meridian', 'Use Meridian tables.', null);
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		addProject(directory, {
			id: 'meridian',
			policyPath: meridian.policyPath,
			repositories: [meridian.base],
		});
		const before = readFileSync(file);

		const atlasOut = runSkill(
			{ action: 'show', skill: 'onboard', workspace: atlas.base },
			{ directory },
		);
		const meridianOut = runSkill(
			{ action: 'show', skill: 'review', project: 'meridian', focus: 'staged' },
			{ directory },
		);

		expect(atlasOut.code).toBe(0);
		expect(atlasOut.stdout).toContain('Bound project context (read-only)');
		expect(atlasOut.stdout).toContain('Use Atlas queues.');
		expect(atlasOut.stdout).toContain('buckets of 25');
		expect(atlasOut.stdout).not.toContain('Meridian');
		expect(atlasOut.stdout).not.toContain('SECRET BODY SENTINEL');
		expect(atlasOut.stdout).not.toContain('EXCLUDED SENTINEL');
		expect(atlasOut.stdout).not.toContain('private');
		expect(atlasOut.stdout).not.toContain(home);

		expect(meridianOut.code).toBe(0);
		expect(meridianOut.stdout).toContain('## Requested focus');
		expect(meridianOut.stdout).toContain('- staged');
		expect(meridianOut.stdout).toContain('Use Meridian tables.');
		expect(meridianOut.stdout).toContain('4 digits, flat');
		expect(meridianOut.stdout).not.toContain('Atlas');
		expect(meridianOut.stdout).not.toContain('SECRET BODY SENTINEL');
		expect(meridianOut.stdout).not.toContain('EXCLUDED SENTINEL');
		expect(meridianOut.stdout).not.toContain(home);

		expect(readFileSync(file)).toEqual(before);
	});

	it('includes opt-in saved progress only in bound learn prompts and leaves zero files by default', () => {
		const { directory, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'), 'Atlas', 'Use Atlas queues.', 25);
		const meridian = seedProject(join(home, 'meridian'), 'Meridian', 'Use Meridian tables.', null);
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		addProject(directory, {
			id: 'meridian',
			policyPath: meridian.policyPath,
			repositories: [meridian.base],
		});

		// Default learn prompt: no progress section and no progress/ directory created
		const beforeOptIn = runSkill(
			{ action: 'show', skill: 'learn', workspace: atlas.base },
			{ directory },
		);
		expect(beforeOptIn.code).toBe(0);
		expect(beforeOptIn.stdout).not.toContain('Saved learning progress');
		expect(existsSync(join(directory, 'progress'))).toBe(false);

		// Opt in for atlas via lore skill progress record
		const recorded = runSkill(
			{
				action: 'progress',
				command: {
					action: 'record',
					topic: 'idempotency',
					status: 'completed',
					notes: 'Verified dual-shop test',
					workspace: atlas.base,
				},
			},
			{ directory },
		);
		expect(recorded.code).toBe(0);

		const afterOptIn = runSkill(
			{ action: 'show', skill: 'learn', workspace: atlas.base },
			{ directory },
		);
		expect(afterOptIn.code).toBe(0);
		expect(afterOptIn.stdout).toContain('## Saved learning progress (local, developer-owned)');
		expect(afterOptIn.stdout).toContain('`idempotency` — completed');
		expect(afterOptIn.stdout).toContain('Verified dual-shop test');

		// Non-learn skill on atlas and learn skill on meridian do not include atlas progress
		const onboardAtlas = runSkill(
			{ action: 'show', skill: 'onboard', workspace: atlas.base },
			{ directory },
		);
		expect(onboardAtlas.code).toBe(0);
		expect(onboardAtlas.stdout).not.toContain('Saved learning progress');

		const learnMeridian = runSkill(
			{ action: 'show', skill: 'learn', project: 'meridian' },
			{ directory },
		);
		expect(learnMeridian.code).toBe(0);
		expect(learnMeridian.stdout).not.toContain('Saved learning progress');
		expect(learnMeridian.stdout).not.toContain('idempotency');
	});

	it('parses and renders portable read-only skill templates without touching disk', () => {
		expect(skillArguments(['template', 'onboard'])).toEqual({
			action: 'template',
			skill: 'onboard',
			format: 'agent-skill',
		});
		expect(skillArguments(['template', 'review', '--format', 'slash-command', '--json'])).toEqual({
			action: 'template',
			skill: 'review',
			format: 'slash-command',
			json: true,
		});
		expect(() => skillArguments(['template', 'review', '--format', 'unknown'])).toThrow(
			/Unknown --format/,
		);
		expect(() =>
			skillArguments(['template', 'review', '--workspace', '/example/a', '--project', 'atlas']),
		).toThrow(/at most one/);

		const agentSkill = runSkill({
			action: 'template',
			skill: 'onboard',
			format: 'agent-skill',
		});
		expect(agentSkill.code).toBe(0);
		expect(agentSkill.stderr).toBe('');
		expect(agentSkill.stdout).toContain('name: lore-onboard');
		expect(agentSkill.stdout).toContain('description: "Orient a contributor');
		expect(agentSkill.stdout).toContain('# Lore Skill: Developer Onboarding (/onboard)');

		const slash = runSkill({
			action: 'template',
			skill: 'review',
			format: 'slash-command',
		});
		expect(slash.code).toBe(0);
		expect(slash.stdout).toContain('argument-hint:');
		expect(slash.stdout).toContain('## Requested focus\n\n$ARGUMENTS');

		const vscode = runSkill({
			action: 'template',
			skill: 'learn',
			format: 'vscode-prompt',
			json: true,
		});
		expect(vscode.code).toBe(0);
		const parsed = JSON.parse(vscode.stdout) as {
			name: string;
			format: string;
			suggestedFileName: string;
			content: string;
		};
		expect(parsed.name).toBe('learn');
		expect(parsed.format).toBe('vscode-prompt');
		expect(parsed.suggestedFileName).toBe('lore-learn.prompt.md');
		expect(parsed.content).toContain('agent: ask');
		expect(parsed.content).toContain('${input:focus:');
	});

	it('binds optional read-only project context on skill template and fails closed when unlinked', () => {
		const { directory, file, home } = syntheticRegistry();
		initializeRegistry(directory);
		const atlas = seedProject(join(home, 'atlas'), 'Atlas', 'Use Atlas queues.', 25);
		const unlinked = join(home, 'unlinked');
		mkdirSync(unlinked, { recursive: true });
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		const before = readFileSync(file);

		const bound = runSkill(
			{
				action: 'template',
				skill: 'review',
				format: 'slash-command',
				workspace: atlas.base,
			},
			{ directory },
		);
		expect(bound.code).toBe(0);
		expect(bound.stdout).toContain('Bound project context (read-only)');
		expect(bound.stdout).toContain('Use Atlas queues.');
		expect(bound.stdout).not.toContain('SECRET BODY SENTINEL');
		expect(bound.stdout).not.toContain('EXCLUDED SENTINEL');
		expect(bound.stdout).not.toContain(home);

		const denied = runSkill(
			{
				action: 'template',
				skill: 'review',
				format: 'agent-skill',
				workspace: unlinked,
			},
			{ directory },
		);
		expect(denied.code).toBe(1);
		expect(denied.stdout).toBe('');
		expect(denied.stderr).not.toBe('');

		expect(readFileSync(file)).toEqual(before);
		expect(existsSync(join(directory, 'progress'))).toBe(false);
	});
});
