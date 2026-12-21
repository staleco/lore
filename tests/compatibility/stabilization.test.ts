import {
	chmodSync,
	linkSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cliProcess } from '../helpers/cliProcess.ts';
import { catalog, initialize, payload, workspaceProcess } from '../helpers/mcpProcess.ts';
import { syntheticPolicy, syntheticProject } from '../helpers/syntheticProject.ts';
import { syntheticRegistry } from '../helpers/syntheticRegistry.ts';

function seedFlatProject(root: string) {
	const docsRoot = join(root, 'docs');
	mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
	const policyPath = join(root, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify(
			{
				...syntheticPolicy('Atlas'),
				docsRoot: './docs',
				adr: { directory: 'decisions', digits: 4, bucketSize: null },
			},
			null,
			2,
		)}\n`,
	);
	writeFileSync(
		join(docsRoot, 'decisions', '0001-flat.md'),
		'---\ntitle: Flat ADR\nstatus: accepted\n---\nFlat decision body.\n',
	);
	return {
		base: realpathSync.native(root),
		docsRoot: realpathSync.native(docsRoot),
		policyPath: realpathSync.native(policyPath),
	};
}

it('recovers cleanly after removing an abandoned hard-linked init staging file (nlink === 2)', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	expect(
		(await cliProcess(home, ['project', 'add', 'atlas', '--config', atlas.policyPath])).code,
	).toBe(0);

	const staging = join(directory, '.projects-abandoned.tmp');
	linkSync(file, staging);
	expect(statSync(file).nlink).toBe(2);

	const blockedRead = await cliProcess(home, ['project', 'list']);
	expect(blockedRead.code).toBe(1);
	expect(blockedRead.stderr).toContain('Unsafe registry storage');

	const blockedWrite = await cliProcess(home, ['discovery', 'set', 'assisted']);
	expect(blockedWrite.code).toBe(1);
	expect(blockedWrite.stderr).toContain('Unsafe registry storage');

	unlinkSync(staging);
	expect((await cliProcess(home, ['project', 'list'])).stdout).toContain('atlas');
	expect((await cliProcess(home, ['discovery', 'set', 'assisted'])).code).toBe(0);
}, 45_000);

it('keeps readers available during an abandoned projects.lock and restores writes after cleanup', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	atlas.seed('guide.md', 'recovery sentinel');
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

	const lock = join(directory, 'projects.lock');
	writeFileSync(lock, '', { mode: 0o600 });
	chmodSync(lock, 0o600);
	const before = readFileSync(file);

	expect((await cliProcess(home, ['project', 'list'])).stdout).toContain('atlas');
	expect((await cliProcess(home, ['project', 'show', 'atlas'])).stdout).toContain(atlas.base);
	expect(
		(await cliProcess(home, ['search', 'sentinel', '--workspace', atlas.base])).stdout,
	).toContain('guide.md');

	const blocked = await cliProcess(home, ['discovery', 'set', 'assisted']);
	expect(blocked.code).toBe(1);
	expect(blocked.stderr).toContain('Registry locked');
	expect(readFileSync(file)).toEqual(before);

	unlinkSync(lock);
	expect((await cliProcess(home, ['discovery', 'set', 'assisted'])).code).toBe(0);
}, 45_000);

it('supports legacy schema v1 upgrade to assisted discovery and manual downgrade round-trip', async () => {
	const { home, directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	chmodSync(directory, 0o700);
	const legacy = {
		schemaVersion: 1,
		projects: [
			{
				id: 'atlas',
				policyPath: atlas.policyPath,
				docsRoot: atlas.docsRoot,
				readOnly: true,
			},
		],
		repositories: [{ path: atlas.base, projectId: 'atlas' }],
	};
	writeFileSync(file, `${JSON.stringify(legacy, null, 2)}\n`, { mode: 0o600 });
	chmodSync(file, 0o600);

	expect((await cliProcess(home, ['discovery'])).stdout).toBe('Discovery: explicit\n');
	expect((await cliProcess(home, ['discovery', 'set', 'assisted'])).code).toBe(0);
	expect(JSON.parse(readFileSync(file, 'utf8')).discovery).toBe('assisted');
	expect(statSync(file).mode & 0o777).toBe(0o600);

	const downgraded = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
	delete downgraded.discovery;
	writeFileSync(file, `${JSON.stringify(downgraded, null, 2)}\n`, { mode: 0o600 });
	chmodSync(file, 0o600);

	expect((await cliProcess(home, ['discovery'])).stdout).toBe('Discovery: explicit\n');
	expect((await cliProcess(home, ['status', '--project', 'atlas'])).code).toBe(0);
}, 45_000);

it('isolates offline or redirected checkouts and cleans up stale registrations safely', async () => {
	const { home } = syntheticRegistry();
	const atlas = syntheticProject('Atlas');
	const meridian = syntheticProject('Meridian');
	meridian.seed('notes.md', 'meridian healthy');
	const spare = join(home, 'spare-checkout');
	const otherTarget = join(home, 'redirect-target');
	mkdirSync(spare);
	mkdirSync(otherTarget);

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
	expect(
		(
			await cliProcess(home, [
				'project',
				'add',
				'meridian',
				'--config',
				meridian.policyPath,
				'--repo',
				meridian.base,
				'--repo',
				spare,
			])
		).code,
	).toBe(0);

	rmSync(atlas.base, { recursive: true, force: true });
	expect(
		(await cliProcess(home, ['search', 'healthy', '--workspace', meridian.base])).stdout,
	).toContain('notes.md');
	expect((await cliProcess(home, ['project', 'remove', 'atlas', '--unlink'])).code).toBe(0);
	expect((await cliProcess(home, ['project', 'list'])).stdout).not.toContain('atlas');

	rmSync(spare, { recursive: true, force: true });
	symlinkSync(otherTarget, spare);
	const redirectedUnlink = await cliProcess(home, ['unlink', '--repo', spare]);
	expect(redirectedUnlink.code).toBe(1);
	expect(redirectedUnlink.stderr).toContain('resolves elsewhere');

	unlinkSync(spare);
	expect((await cliProcess(home, ['unlink', '--repo', spare])).code).toBe(0);
}, 45_000);

it('runs bucketed and flat-ADR policies independently across CLI and concurrent MCP sessions', async () => {
	const { home } = syntheticRegistry();
	const bucketed = syntheticProject('Atlas');
	bucketed.seed('decisions/0000-0024/0001-bucketed.md', '---\ntitle: Bucketed\n---\nBody.\n');
	const flat = seedFlatProject(join(home, 'flat-project'));

	expect((await cliProcess(home, ['init', '--registry-only'])).code).toBe(0);
	expect(
		(
			await cliProcess(home, [
				'project',
				'add',
				'bucketed',
				'--config',
				bucketed.policyPath,
				'--repo',
				bucketed.base,
			])
		).code,
	).toBe(0);
	expect(
		(
			await cliProcess(home, [
				'project',
				'add',
				'flatproj',
				'--config',
				flat.policyPath,
				'--repo',
				flat.base,
				'--read-write',
			])
		).code,
	).toBe(0);

	const bucketNext = await cliProcess(home, ['adr', 'next', '--workspace', bucketed.base]);
	expect(bucketNext.code).toBe(0);
	expect(bucketNext.stdout).toContain('Bucket: decisions/000-025');
	expect(bucketNext.stdout).toContain('Prefix: decisions/000-025/0002-');

	const flatNext = await cliProcess(home, ['adr', 'next', '--workspace', flat.base]);
	expect(flatNext.code).toBe(0);
	expect(flatNext.stdout).not.toContain('Bucket:');
	expect(flatNext.stdout).toContain('Prefix: decisions/0002-');

	const roServer = workspaceProcess(home, bucketed.base);
	const rwServer = workspaceProcess(home, flat.base, '--read-write');
	try {
		await initialize(roServer);
		await initialize(rwServer);
		expect(await catalog(roServer)).toHaveLength(5);
		expect(await catalog(rwServer)).toHaveLength(7);

		writeFileSync(bucketed.policyPath, '{corrupt');
		const flatCall = payload(await rwServer.call('next_adr_number'));
		expect(flatCall.bucketDirectory).toBeNull();
		expect(flatCall.nextNumber).toBe('0002');
	} finally {
		await Promise.all([roServer.finish(), rwServer.finish()]);
	}
}, 45_000);
