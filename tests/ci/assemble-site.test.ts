import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { parseCommand } from '../../scripts/docs/assemble-site.ts';
import { assembleSite, MAX_SNAPSHOTS } from '../../scripts/docs/snapshots/assemble.ts';
import { createSnapshot } from '../../scripts/docs/snapshots/create.ts';

let root: string;
let output: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'lore-assembly-'));
	output = join(root, 'pages');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function snapshot(version: string, base = '/lore', commit = 'a'.repeat(40), text = version) {
	const dir = mkdtempSync(join(root, 'build-'));
	const dist = join(dir, 'dist');
	const mount = `${base === '/' ? '' : base}/${version}`;
	for (const route of ['', 'cli', 'getting-started', 'clients', 'mcp', 'docs', 'docs/guide']) {
		mkdirSync(join(dist, route), { recursive: true });
		writeFileSync(
			join(dist, route, 'index.html'),
			`<h1 id="intro">${text}</h1><a href="${mount}/cli/">CLI</a><script src="${mount}/site.js"></script>`,
		);
	}
	writeFileSync(join(dist, 'site.js'), `// ${text}`);
	const destination = join(dir, 'snapshot');
	createSnapshot({ version, base, commit, dist, output: destination });
	return destination;
}

function initial(...snapshots: string[]): string {
	const previous = join(root, 'previous');
	assembleSite({ snapshots, output: previous, previous: null });
	return join(previous, 'versions.json');
}

it.each(['/', '/lore'])('preserves deep links and selects the newest release under %s', (base) => {
	const older = snapshot('v0.9.0', base);
	const latest = snapshot('v0.10.0', base);
	const preview = snapshot('next', base);
	const previous = initial(older);
	const index = assembleSite({ snapshots: [preview, latest, older], output, previous });
	expect(index.latest).toBe('v0.10.0');
	expect(index.versions.map((entry) => entry.version)).toEqual(['v0.10.0', 'v0.9.0', 'next']);
	expect(JSON.parse(readFileSync(join(output, 'versions.json'), 'utf8'))).toEqual(index);
	for (const name of ['index.html', 'docs/guide/index.html']) {
		const html = readFileSync(join(output, name), 'utf8');
		expect(html).toBe(readFileSync(join(latest, 'site', name), 'utf8'));
		expect(html).toContain('id="intro"');
		expect(html).toContain(`href="${base === '/' ? '' : base}/v0.10.0/cli/"`);
	}
	for (const version of ['v0.9.0', 'v0.10.0', 'next']) {
		expect(readFileSync(join(output, version, 'site.js'), 'utf8')).toBe(`// ${version}`);
		expect(existsSync(join(output, version, 'snapshot.json'))).toBe(false);
	}
	expect(existsSync(join(output, '.nojekyll'))).toBe(true);
});

it('keeps the default stable across backfills, preview replacement and reordered retries', () => {
	const latest = snapshot('v1.0.0');
	const previous = initial(latest, snapshot('next'));
	const preview = snapshot('next', '/lore', 'b'.repeat(40), 'new preview');
	const snapshots = [latest, snapshot('v0.9.1'), preview];
	const index = assembleSite({ snapshots, output, previous });
	expect(index.latest).toBe('v1.0.0');
	expect(readFileSync(join(output, 'next/index.html'), 'utf8')).toContain('new preview');
	const retry = assembleSite({
		snapshots: snapshots.toReversed(),
		output: join(root, 'retry'),
		previous: join(output, 'versions.json'),
	});
	expect(retry).toEqual(index);
});

it('fails closed on lost history, changed release bytes or a moved tag', () => {
	const previous = initial(snapshot('v1.2.0'));
	const original = readFileSync(previous);
	for (const replacement of [
		snapshot('v1.3.0'),
		snapshot('v1.2.0', '/lore', 'b'.repeat(40)),
		snapshot('v1.2.0', '/lore', 'a'.repeat(40), 'changed'),
	]) {
		expect(() => assembleSite({ snapshots: [replacement], output, previous })).toThrow('published');
		expect(existsSync(output)).toBe(false);
	}
	expect(readFileSync(previous)).toEqual(original);
});

it('refuses missing, linked or inconsistent previous indexes instead of bootstrapping', () => {
	const snapshots = [snapshot('v1.2.0')];
	const previous = join(root, 'versions.json');
	const run = () => assembleSite({ snapshots, output, previous });
	expect(run).toThrow();
	const valid = initial(...snapshots);
	symlinkSync(valid, previous);
	expect(run).toThrow('without links');
	rmSync(previous);
	writeFileSync(previous, readFileSync(valid, 'utf8').replace('v1.2.0', 'v1.1.0'));
	expect(run).toThrow('previous version index');
	expect(existsSync(output)).toBe(false);
});

it('rejects ambiguous catalogs and excess snapshot counts', () => {
	const release = snapshot('v1.0.0');
	const run = (snapshots: string[]) => assembleSite({ snapshots, output, previous: null });
	expect(() => run([snapshot('next')])).toThrow('release snapshot');
	expect(() => run([release, snapshot('v1.0.0')])).toThrow('Duplicate');
	expect(() => run([release, snapshot('v1.1.0', '/')])).toThrow('Mixed');
	expect(() => run(Array.from({ length: MAX_SNAPSHOTS + 1 }, () => release))).toThrow('between');
	expect(existsSync(output)).toBe(false);
});

it('removes incomplete output on corruption, then recovers without overwriting prior output', () => {
	const candidate = snapshot('v2.0.0');
	const originalRelease = snapshot('v1.0.0');
	const snapshots = [originalRelease, candidate];
	const previous = initial(originalRelease);
	const file = join(candidate, 'site/site.js');
	const original = readFileSync(file);
	writeFileSync(file, 'damaged');
	const run = () => assembleSite({ snapshots, previous, output });
	expect(run).toThrow('inventory mismatch');
	expect(existsSync(output)).toBe(false);
	writeFileSync(file, original);
	expect(run().latest).toBe('v2.0.0');
	expect(run).toThrow();
	expect(readFileSync(join(output, 'v2.0.0/site.js'))).toEqual(original);
});

it('requires explicit bootstrap or prior history and accepts repeated snapshot arguments', () => {
	const args = ['assemble', '--snapshot', 'a', '--snapshot', 'b', '--out', 'pages'];
	expect(() => parseCommand(args)).toThrow();
	expect(() => parseCommand([...args, '--initial', '--previous', 'index'])).toThrow();
	expect(() => parseCommand([...args, '--previous', 'a', '--previous=b'])).toThrow();
	expect(parseCommand([...args, '--previous', 'index'])).toMatchObject({
		previous: 'index',
		snapshots: ['a', 'b'],
	});
});

it('parses a named preview and rejects missing identity or malformed verification pins', () => {
	const args = [
		'create',
		'--dist',
		'dist',
		'--out',
		'out',
		'--base',
		'/lore/',
		'--version',
		'next',
	];
	expect(() => parseCommand(args)).toThrow();
	expect(parseCommand([...args, '--commit', 'a'.repeat(40)])).toMatchObject({
		base: '/lore',
		version: 'next',
	});
	expect(() => parseCommand(['verify', '--snapshot', 'a', '--sha256', 'bad'])).toThrow();
});
