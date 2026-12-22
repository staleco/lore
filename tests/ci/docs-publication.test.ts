import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { preparePublication } from '../../scripts/docs/publication/prepare.ts';
import { planPublication, publicationRequest } from '../../scripts/docs/publication/state.ts';
import { packSnapshot } from '../../scripts/docs/snapshots/archive.ts';
import { buildSnapshot } from './docs-fixtures.ts';

const request = { tag: 'v0.3.0', base: '/lore', refresh: false, publish: true };
let root: string;
let state: string;
let live: string;
let pending: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-publication-'));
	state = join(root, 'state');
	live = join(state, 'live');
	pending = join(state, 'pending');
	mkdirSync(live, { recursive: true });
	writeFileSync(join(live, 'initial'), '/lore\n');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function workdir() {
	return mkdtempSync(join(root, 'run-'));
}

function setup() {
	const older = buildSnapshot(root, { version: 'v0.2.0' });
	const latest = buildSnapshot(root, { version: request.tag });
	const preview = buildSnapshot(root, { version: 'next' });
	const downloads = new Map(
		[older, latest].map(({ snapshot, directory }) => [
			snapshot.version,
			packSnapshot(directory, snapshot.sha256),
		]),
	);
	const options = {
		state,
		request,
		work: workdir(),
		candidate: latest.snapshot,
		download: async (version: string) => {
			const archive = downloads.get(version);
			if (!archive) throw new Error('Missing release.');
			return archive;
		},
		smoke: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
	};
	return { options, older: older.snapshot, preview, downloads };
}

function promote(checkpoint: string) {
	renameSync(live, join(workdir(), 'previous'));
	renameSync(checkpoint, live);
}

it('requires a fresh main dispatch, explicit booleans and recovery evidence for live writes', () => {
	const env = {
		GITHUB_REF: 'refs/heads/main',
		DOCS_TAG: request.tag,
		ASTRO_BASE: request.base,
		DRY_RUN: 'true',
		REFRESH_PREVIEW: 'false',
		GITHUB_RUN_ATTEMPT: '1',
	};
	expect(publicationRequest(env).publish).toBe(false);
	expect(() => publicationRequest({ ...env, DRY_RUN: 'false' })).toThrow('approval');
	const ready = { ...env, DRY_RUN: 'false', DOCS_READY: 'true' };
	expect(publicationRequest(ready)).toEqual(request);
	for (const change of [
		{ GITHUB_REF: 'refs/heads/topic' },
		{ DOCS_TAG: 'next' },
		{ DRY_RUN: '' },
		{ ASTRO_BASE: '/other' },
		{ GITHUB_RUN_ATTEMPT: '2' },
	]) {
		expect(() => publicationRequest({ ...ready, ...change })).toThrow();
	}
});

it('checks root and snapshot mounts on dry runs without staging a state update', async () => {
	const { options } = setup();
	const index = await preparePublication({ ...options, request: { ...request, publish: false } });
	expect(index.latest).toBe(request.tag);
	expect(options.smoke).toHaveBeenCalledWith(join(options.work, 'pages'), '/lore');
	expect(options.smoke).toHaveBeenCalledWith(join(options.work, 'pages/v0.3.0'), '/lore/v0.3.0');
	expect(existsSync(join(options.work, 'checkpoint'))).toBe(false);
	expect(existsSync(pending)).toBe(false);
});

it('cannot bootstrap from missing or malformed history, or a different base', async () => {
	const { options } = setup();
	const plan = () => planPublication(state, request, options.candidate);
	writeFileSync(join(live, 'initial'), '/\n');
	expect(plan).toThrow('initial');
	rmSync(join(live, 'initial'));
	expect(plan).toThrow();
	writeFileSync(join(live, 'versions.json'), '{}');
	expect(plan).toThrow();
});

it('stops on a failed candidate or a lost release and retries from the unchanged live index', async () => {
	const { options, older, downloads } = setup();
	await preparePublication({
		...options,
		candidate: older,
		request: { ...request, tag: older.version },
	});
	promote(join(options.work, 'checkpoint'));
	const prior = readFileSync(join(live, 'versions.json'));
	const failed = workdir();
	options.smoke.mockRejectedValueOnce(new Error('Broken anchor.'));
	await expect(preparePublication({ ...options, work: failed })).rejects.toThrow('anchor');
	expect(existsSync(join(failed, 'checkpoint'))).toBe(false);
	const retained = new Map(downloads);
	downloads.delete(older.version);
	await expect(preparePublication({ ...options, work: workdir() })).rejects.toThrow('Missing');
	for (const [key, value] of retained) downloads.set(key, value);
	const retry = await preparePublication({ ...options, work: workdir() });
	expect(retry.versions.map((item) => item.version)).toEqual([request.tag, older.version]);
	expect(readFileSync(join(live, 'versions.json'))).toEqual(prior);
});

it('locks a failed deployment to the same release and saved preview until successful promotion', async () => {
	const { options, preview, older } = setup();
	const first = await preparePublication({
		...options,
		request: { ...request, refresh: true },
		previewBuild: { dist: preview.dist, commit: preview.snapshot.commit },
	});
	renameSync(join(options.work, 'checkpoint'), pending);
	expect(() => planPublication(state, { ...request, tag: older.version }, older)).toThrow(
		'pending',
	);
	expect(() => planPublication(state, { ...request, refresh: true }, options.candidate)).toThrow();
	const moved = { ...options.candidate, commit: 'c'.repeat(40) };
	expect(() => planPublication(state, request, moved)).toThrow('replace');
	const work = workdir();
	expect(await preparePublication({ ...options, work })).toEqual(first);
	expect(readFileSync(join(work, 'checkpoint/next.tar.gz'))).toEqual(
		readFileSync(join(pending, 'next.tar.gz')),
	);
	expect(existsSync(join(live, 'initial'))).toBe(true);
	promote(pending);
	const backfill = await preparePublication({
		...options,
		work: workdir(),
		candidate: older,
		request: { ...request, tag: older.version },
	});
	expect(backfill.latest).toBe(request.tag);
	expect(backfill.versions.at(-1)).toEqual(first.versions.at(-1));
});
