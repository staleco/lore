import { globSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { isBuiltin } from 'node:module';
import ts from 'typescript';
import { expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };
import { PUBLIC_DOC_PATTERNS, PUBLIC_DOCS_ROOT } from '../../site/src/lib/public-docs.ts';
import { loadPolicy } from '../../src/policy/loadPolicy.ts';

const root = resolve(import.meta.dirname, '../..');
const entries = globSync(
	['src/**', 'packages/**', 'scripts/**', 'tests/**', 'examples/**', 'docs/**'],
	{
		cwd: root,
		withFileTypes: true,
		exclude: (entry) => entry.name === 'bin' || entry.name === 'node_modules',
	},
);
const files = entries
	.filter((entry) => entry.isFile())
	.map((entry) => relative(root, resolve(entry.parentPath, entry.name)));

it('keeps Lore private and independently installable with only pinned development tools', () => {
	expect(manifest.private).toBe(true);
	for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
		expect(manifest).not.toHaveProperty(field);
	}
	for (const [name, version] of Object.entries(manifest.devDependencies)) {
		expect(name).not.toMatch(/^@stalehub\//);
		expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
	}
	const tuiManifest = JSON.parse(
		readFileSync(resolve(root, 'packages/lore-tui/package.json'), 'utf8'),
	) as Record<string, unknown>;
	expect(tuiManifest.private).toBe(true);
	for (const field of ['dependencies', 'peerDependencies']) {
		expect(tuiManifest).not.toHaveProperty(field);
	}
	if (tuiManifest.optionalDependencies !== undefined) {
		for (const name of Object.keys(tuiManifest.optionalDependencies as Record<string, unknown>)) {
			expect(name).toMatch(/^@staleco\/lore-tui-[a-z0-9-]+$/);
		}
	}
	const siteManifest = JSON.parse(
		readFileSync(resolve(root, 'site/package.json'), 'utf8'),
	) as Record<string, unknown>;
	expect(siteManifest.private).toBe(true);
	for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
		expect(siteManifest).not.toHaveProperty(field);
	}
	for (const [name, version] of Object.entries(
		(siteManifest.devDependencies ?? {}) as Record<string, string>,
	)) {
		expect(name).not.toMatch(/^@stalehub\//);
		expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
	}
});

it('keeps source, scripts, tests, examples and documentation in the checkout', () => {
	const links = entries.filter((entry) => entry.isSymbolicLink());
	expect(links).toEqual([]);
});

it('keeps the site collection and developer decisions in separate policy roots', () => {
	const developer = loadPolicy(resolve(root, 'lore.config.json'));
	const publicDocs = loadPolicy(resolve(root, 'lore.public.config.json'));
	expect(developer.docsRoot).toBe(resolve(root, 'docs'));
	expect(publicDocs.docsRoot).toBe(resolve(root, 'packages/docs-public'));
	expect(resolve(root, PUBLIC_DOCS_ROOT)).toBe(publicDocs.docsRoot);
	const decisions = globSync(`${developer.policy.adr.directory}/*.md`, { cwd: developer.docsRoot });
	expect(decisions.length).toBeGreaterThan(0);
	const pages = globSync(PUBLIC_DOC_PATTERNS, { cwd: publicDocs.docsRoot });
	expect(pages).toContain('README.md');
	expect(pages).toContain('reference/cli.md');
	expect(pages).not.toContain('guides/github-pages.md');
	expect(pages).not.toContain('guides/cloudflare.md');
	expect(pages.sort()).toEqual(globSync('**/*.md', { cwd: publicDocs.docsRoot }).sort());
});

it('allows only local imports and Node built-ins at runtime, plus declared tooling in tests', () => {
	const violations: string[] = [];
	for (const path of files.filter((name) => /\.[cm]?[jt]s$/.test(name))) {
		const file = resolve(root, path);
		const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles;
		for (const { fileName } of imports) {
			if (isBuiltin(fileName)) continue;
			if (fileName.startsWith('./') || fileName.startsWith('../')) {
				const target = relative(root, resolve(dirname(file), fileName));
				if (
					path.startsWith(`src${sep}`) &&
					!path.endsWith('.test.ts') &&
					target.startsWith(`packages${sep}`)
				) {
					violations.push(`${path}: ${fileName} (core src/ must not statically import packages/)`);
					continue;
				}
				if (!isAbsolute(target) && target !== '..' && !target.startsWith(`..${sep}`)) continue;
			} else if (path.startsWith(`tests${sep}`) || path.endsWith('.test.ts')) {
				const tools = Object.keys(manifest.devDependencies);
				if (tools.some((name) => fileName === name || fileName.startsWith(`${name}/`))) continue;
			}
			violations.push(`${path}: ${fileName}`);
		}
	}
	expect(violations).toEqual([]);
});

it('keeps adopter-specific packages and workstation paths out of the engine and sample data', () => {
	const violations: string[] = [];
	for (const path of files) {
		if (!/^(src|packages|scripts|examples|tests\/fixtures)\//.test(path)) continue;
		const file = resolve(root, path);
		if (
			/@stalehub\/|stalehub_docs_mcp_|\/Users\/[^/]+\/|\/home\/[^/]+\//i.test(
				readFileSync(file, 'utf8'),
			)
		) {
			violations.push(path);
		}
	}
	expect(violations).toEqual([]);
});
