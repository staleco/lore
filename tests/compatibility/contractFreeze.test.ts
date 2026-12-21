import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { addProject, removeProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';
import { cliProcess } from '../helpers/cliProcess.ts';
import {
	catalog,
	initialize,
	mcpProcess,
	object,
	payload,
	workspaceProcess,
} from '../helpers/mcpProcess.ts';
import { syntheticPolicy, syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

function seedFlatMeridian(root: string) {
	const docsRoot = join(root, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	mkdirSync(join(docsRoot, 'drafts'), { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	const policy = {
		...syntheticPolicy('Meridian'),
		docsRoot: './docs',
		excludedPaths: ['drafts'],
		adr: { directory: 'decisions', digits: 4, bucketSize: null },
		conventions: ['Meridian flat ADR convention.'],
	};
	writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
	writeFileSync(
		join(docsRoot, 'decisions', '0001-baseline.md'),
		'---\ntitle: Meridian Baseline\nstatus: accepted\n---\nMeridian stable body.\n',
	);
	writeFileSync(join(docsRoot, 'drafts', 'wip.md'), 'Excluded Meridian draft.\n');
	return {
		base: realpathSync.native(root),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

describe('Phase 7/8 stable contract freeze', () => {
	it('enforces single authoritative version and stable CLI exit codes (0, 1, 2)', async () => {
		const { home } = syntheticRegistry();
		const atlas = syntheticProject('Atlas');
		atlas.seed('guide.md', '---\ntitle: Guide\n---\nAtlas contract sentinel.\n');

		const ver = await cliProcess(home, ['version']);
		expect(ver).toEqual({ code: 0, stdout: `lore ${manifest.version}\n`, stderr: '' });
		expect((await cliProcess(home, ['--help'])).code).toBe(0);
		expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
		expect(
			(
				await cliProcess(home, [
					'project',
					'add',
					'atlas',
					'--config',
					atlas.policyPath,
					'--repo',
					atlas.base,
				])
			).code,
		).toBe(0);

		const server = workspaceProcess(home, atlas.base);
		try {
			const init = await initialize(server);
			expect(object(init.serverInfo)).toEqual({ name: 'lore', version: manifest.version });
			const described = payload(await server.call('describe_docs'));
			expect(described.serverVersion).toBe(manifest.version);
		} finally {
			expect(await server.finish()).toEqual({ code: 0, stderr: '' });
		}

		// Stable exit 0 across core read, registry, discovery, skill, and status commands
		const exitZeroCases = [
			['project', 'list'],
			['discovery'],
			['list', '--workspace', atlas.base],
			['search', 'sentinel', '--workspace', atlas.base],
			['read', 'guide.md', '--workspace', atlas.base],
			['adr', 'next', '--workspace', atlas.base],
			['adr', 'template', 'Retry policy', '--workspace', atlas.base],
			['docs', 'check', '--workspace', atlas.base],
			['policy', 'template'],
			['policy', 'check', '--config', atlas.policyPath],
			['skill', 'list'],
			['skill', 'show', 'onboard', '--workspace', atlas.base],
			['skill', 'template', 'review', '--workspace', atlas.base],
			['skill', 'progress', 'show', '--workspace', atlas.base],
			['status', '--workspace', atlas.base],
			['completion', 'zsh'],
		];
		for (const [argv, res] of await Promise.all(
			exitZeroCases.map(async (argv) => [argv, await cliProcess(home, argv)] as const),
		)) {
			expect(res.code, argv.join(' ')).toBe(0);
		}

		// Stable exit 0 with valid JSON stdout on opt-in --json read-only commands
		const jsonZeroCases = [
			['version', '--json'],
			['list', '--workspace', atlas.base, '--json'],
			['adr', 'template', 'Retry policy', '--workspace', atlas.base, '--json'],
			['docs', 'check', '--workspace', atlas.base, '--json'],
			['policy', 'template', '--json'],
			['policy', 'check', '--config', atlas.policyPath, '--json'],
			['project', 'list', '--json'],
			['skill', 'list', '--json'],
			[
				'skill',
				'template',
				'review',
				'--format',
				'slash-command',
				'--workspace',
				atlas.base,
				'--json',
			],
			['skill', 'progress', 'show', '--workspace', atlas.base, '--json'],
			['status', '--workspace', atlas.base, '--json'],
			['doctor', '--config', atlas.policyPath, '--json'],
		];
		for (const [argv, res] of await Promise.all(
			jsonZeroCases.map(async (argv) => [argv, await cliProcess(home, argv)] as const),
		)) {
			expect(res.code, argv.join(' ')).toBe(0);
			expect(res.stderr, argv.join(' ')).toBe('');
			expect(() => JSON.parse(res.stdout), argv.join(' ')).not.toThrow();
		}

		// Diagnostic --json emits completed sanitized report on exit 1 failed checks (ADR 0019)
		const diagFail = await cliProcess(home, ['status', '--project', 'unknown', '--json']);
		expect(diagFail.code).toBe(1);
		expect(diagFail.stderr.trim()).not.toBe('');
		expect((JSON.parse(diagFail.stdout) as { ok: boolean }).ok).toBe(false);

		// Stable exit 1 (operational / denial) with empty stdout
		const exitOneCases = [
			['read', 'missing.md', '--workspace', atlas.base],
			['read', 'missing.md', '--workspace', atlas.base, '--json'],
			['policy', 'check', '--config', join(home, 'missing.json'), '--json'],
			['docs', 'check', '--project', 'unknown', '--json'],
			['discover', '--workspace', atlas.base],
			['project', 'show', 'unknown'],
			['skill', 'template', 'review', '--project', 'unknown', '--json'],
			['skill', 'progress', 'show', '--project', 'unknown'],
			['tui', '--workspace', atlas.base],
		];
		for (const [argv, res] of await Promise.all(
			exitOneCases.map(async (argv) => [argv, await cliProcess(home, argv)] as const),
		)) {
			expect(res.code, argv.join(' ')).toBe(1);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}

		// Stable exit 2 (invalid usage / flags) with empty stdout
		const exitTwoCases = [
			['unknown-cmd'],
			['search', 'q'],
			['project', 'add', 'Bad_ID', '--config', atlas.policyPath],
			['discovery', 'set', 'invalid'],
			['policy', 'template', '--flat', '--bucket-size', '25'],
			['policy', 'check', '--config', 'relative.json'],
			['docs', 'check', '--workspace', atlas.base, '--project', 'atlas'],
			['skill', 'template', 'review', '--format', 'invalid'],
			['skill', 'progress', 'record', '--project', 'atlas'],
			['init', '--json'],
			['doctor', '--workspace', atlas.base, '--json'],
			['completion', 'powershell'],
			['tui', 'onboard', '--project', 'atlas'],
		];
		for (const [argv, res] of await Promise.all(
			exitTwoCases.map(async (argv) => [argv, await cliProcess(home, argv)] as const),
		)) {
			expect(res.code, argv.join(' ')).toBe(2);
			expect(res.stdout, argv.join(' ')).toBe('');
			expect(res.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	}, 90_000);

	it('freezes MCP protocol negotiation and JSON-RPC error codes over stdio', async () => {
		const atlas = syntheticProject('Atlas');
		atlas.seed('hello.md', 'Hello Atlas.\n');

		for (const [requested, expected] of [
			['2025-06-18', '2025-06-18'],
			['2025-03-26', '2025-03-26'],
			['2024-11-05', '2024-11-05'],
			['2099-01-01', '2025-06-18'],
		] as const) {
			const server = mcpProcess(['--config', atlas.policyPath]);
			try {
				const init = await server.request('initialize', {
					protocolVersion: requested,
					capabilities: {},
					clientInfo: { name: 'freeze-check', version: '1' },
				});
				expect(init.protocolVersion).toBe(expected);
			} finally {
				expect(await server.finish()).toEqual({ code: 0, stderr: '' });
			}
		}

		const server = mcpProcess(['--config', atlas.policyPath]);
		try {
			const init = await initialize(server);
			expect(object(init.capabilities)).toEqual({ tools: {}, prompts: {} });
			expect(await server.request('ping')).toEqual({});

			const promptList = await server.request('prompts/list');
			expect(Array.isArray(promptList.prompts)).toBe(true);
			expect((promptList.prompts as { name: string }[]).map((p) => p.name)).toEqual([
				'onboard',
				'learn',
				'review',
			]);
			const promptRes = await server.request('prompts/get', {
				name: 'onboard',
				arguments: { focus: 'architecture' },
			});
			const messages = promptRes.messages as [
				{ role: string; content: { type: string; text: string } },
			];
			expect(messages[0].role).toBe('user');
			expect(messages[0].content.text).toContain('Requested focus');
			expect(messages[0].content.text).toContain('Bound project context (read-only)');

			server.raw('{not-json');
			const parseErr = await server.receive();
			expect(object(parseErr.error).code).toBe(-32700);

			server.send({ jsonrpc: '2.0', id: 91, method: 'unknown/method', params: {} });
			const methodErr = await server.receive();
			expect(methodErr.id).toBe(91);
			expect(object(methodErr.error).code).toBe(-32601);

			server.send({ jsonrpc: '2.0', id: 92, method: 'tools/call', params: 'not-an-object' });
			const paramsErr = await server.receive();
			expect(paramsErr.id).toBe(92);
			expect(object(paramsErr.error).code).toBe(-32602);

			const extraField = await server.call('list_docs', { unknownArg: true });
			expect(extraField.isError).toBe(true);
		} finally {
			expect(await server.finish()).toEqual({ code: 0, stderr: '' });
		}
	}, 25_000);

	it('upgrades and rolls back one project policy without disrupting a second live project', async () => {
		const { home, directory } = syntheticRegistry();
		const atlas = syntheticProject('Atlas');
		atlas.seed('decisions/0000-0024/0001-initial.md', '---\ntitle: Atlas V1\n---\nV1 body.\n');
		const atlasV2Docs = join(atlas.base, 'docs-v2');
		mkdirSync(join(atlasV2Docs, 'decisions', '0000-0024'), { recursive: true });
		mkdirSync(join(atlasV2Docs, 'internal'), { recursive: true });
		writeFileSync(
			join(atlasV2Docs, 'decisions', '0000-0024', '0001-upgraded.md'),
			'---\ntitle: Atlas V2\n---\nUpgraded V2 body.\n',
		);
		writeFileSync(join(atlasV2Docs, 'internal', 'secret.md'), 'Excluded in V2.\n');

		const meridian = seedFlatMeridian(join(home, 'meridian-project'));
		const originalAtlasPolicy = readFileSync(atlas.policyPath, 'utf8');
		const upgradedAtlasPolicy = `${JSON.stringify(
			{
				...syntheticPolicy('Atlas'),
				docsRoot: '../docs-v2',
				excludedPaths: ['private', 'internal'],
				conventions: ['Atlas V2 upgraded convention.'],
			},
			null,
			2,
		)}\n`;

		initializeRegistry(directory);
		addProject(directory, {
			id: 'atlas',
			policyPath: atlas.policyPath,
			repositories: [atlas.base],
		});
		addProject(directory, {
			id: 'meridian',
			policyPath: meridian.policyPath,
			readOnly: false,
			repositories: [meridian.base],
		});

		const meridianServer = workspaceProcess(home, meridian.base, '--read-write');
		try {
			await initialize(meridianServer);
			expect(await catalog(meridianServer)).toHaveLength(7);

			// Upgrade Atlas policy + docsRoot and re-register atomically
			writeFileSync(atlas.policyPath, upgradedAtlasPolicy);
			removeProject(directory, 'atlas', true);
			addProject(directory, {
				id: 'atlas',
				policyPath: atlas.policyPath,
				repositories: [atlas.base],
			});

			// Meridian live MCP session stays completely unaffected
			const created = payload(
				await meridianServer.call('write_doc', {
					path: 'notes/during-upgrade.md',
					content: 'Meridian undisturbed.\n',
				}),
			);
			expect(created.created).toBe(true);
			expect(payload(await meridianServer.call('next_adr_number')).bucketDirectory).toBeNull();

			// Upgraded Atlas serves docs-v2 and enforces new exclusions
			expect(
				(await cliProcess(home, ['search', 'Upgraded V2', '--workspace', atlas.base])).stdout,
			).toContain('0001-upgraded.md');
			expect(
				(await cliProcess(home, ['read', 'internal/secret.md', '--workspace', atlas.base])).code,
			).toBe(1);

			// Roll back Atlas to original policy + docsRoot
			writeFileSync(atlas.policyPath, originalAtlasPolicy);
			removeProject(directory, 'atlas', true);
			addProject(directory, {
				id: 'atlas',
				policyPath: atlas.policyPath,
				repositories: [atlas.base],
			});

			// Both projects intact after rollback
			expect(
				(await cliProcess(home, ['search', 'V1 body', '--workspace', atlas.base])).stdout,
			).toContain('0001-initial.md');
			const edited = payload(
				await meridianServer.call('edit_doc', {
					path: 'notes/during-upgrade.md',
					target: 'undisturbed',
					replacement: 'verified after rollback',
				}),
			);
			expect(edited.replacements).toBe(1);
			expect(readFileSync(join(meridian.docsRoot, 'notes', 'during-upgrade.md'), 'utf8')).toBe(
				'Meridian verified after rollback.\n',
			);
		} finally {
			expect(await meridianServer.finish()).toEqual({ code: 0, stderr: '' });
		}
		expect(
			(await cliProcess(home, ['read', 'decisions/0001-baseline.md', '--workspace', meridian.base]))
				.stdout,
		).toContain('Meridian stable body.');
	}, 30_000);
});
