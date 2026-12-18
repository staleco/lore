import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { addProject } from '../../src/registry/projects.ts';
import { initializeRegistry } from '../../src/registry/storage.ts';

export interface DemoFixture {
	readonly root: string;
	readonly projectDir: string;
	readonly policyPath: string;
	readonly docsRoot: string;
	readonly workspaceDir: string;
	readonly xdgConfigHome: string;
	readonly emptyXdgConfigHome: string;
	readonly binDir: string;
	readonly cleanup: () => void;
}

const SYNTHETIC_POLICY = {
	docsRoot: './docs',
	allowedExtensions: ['.md'],
	excludedPaths: [],
	limits: {
		maxDocBytes: 65536,
		defaultListLimit: 20,
		maxListLimit: 100,
		defaultSearchLimit: 10,
		maxSearchLimit: 50,
		defaultMatchesPerFile: 3,
		maxMatchesPerFile: 10,
		maxLineSnippetChars: 120,
	},
	adr: {
		directory: 'decisions',
		digits: 4,
		bucketSize: null,
	},
	categories: {
		architecture: 'System boundaries and runtime architecture.',
		decisions: 'Accepted and proposed Architecture Decision Records.',
		guides: 'Operational guides and onboarding walkthroughs.',
	},
	conventions: [
		'Keep project policy outside docsRoot.',
		'Use explicit --workspace or --project selectors.',
	],
};

const SYNTHETIC_DOCS: Readonly<Record<string, string>> = {
	'architecture/overview.md': [
		'---',
		'title: Atlas architecture overview',
		'status: accepted',
		'---',
		'',
		'# Atlas architecture overview',
		'',
		'Atlas shares Markdown architecture notes and ADRs across `atlas-web` and `atlas-api`.',
		'Every read enforces filesystem confinement inside `docsRoot` and runs read-only by default.',
		'',
		'## Core guarantees',
		'',
		'- Explicit workspace or project bindings per invocation.',
		'- Policy files stay outside the served documentation root.',
		'- Local stdio MCP sessions terminate cleanly on exit.',
		'',
	].join('\n'),
	'decisions/0001-local-first.md': [
		'---',
		'number: "0001"',
		'title: Keep project documentation local-first',
		'date: "2026-01-12"',
		'status: accepted',
		'---',
		'',
		'# Keep project documentation local-first',
		'',
		'## Decision',
		'',
		'Store Atlas documentation in Git alongside the owning repository with no cloud sync.',
		'Enforce filesystem confinement on every read and search request.',
		'',
	].join('\n'),
	'decisions/0002-explicit-bindings.md': [
		'---',
		'number: "0002"',
		'title: Require explicit workspace or project selectors',
		'date: "2026-02-04"',
		'status: proposed',
		'---',
		'',
		'# Require explicit workspace or project selectors',
		'',
		'## Proposal',
		'',
		'Never guess a project from the process directory alone; require `--workspace` or `--project`.',
		'',
	].join('\n'),
	'guides/quickstart.md': [
		'---',
		'title: Atlas quickstart',
		'status: accepted',
		'---',
		'',
		'# Atlas quickstart',
		'',
		'Run `lore search "confinement" --project atlas` or launch `lore tui --project atlas`.',
		'',
	].join('\n'),
};

function writeFiles(baseDir: string, files: Readonly<Record<string, string>>): void {
	for (const [relativePath, content] of Object.entries(files)) {
		const target = join(baseDir, relativePath);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content, 'utf8');
	}
}

function writeLoreWrapper(binDir: string, cliMain: string): void {
	mkdirSync(binDir, { recursive: true });
	const wrapper = join(binDir, 'lore');
	const escapedCli = cliMain.replaceAll("'", "'\\''");
	const escapedNode = process.execPath.replaceAll("'", "'\\''");
	writeFileSync(wrapper, `#!/bin/sh\nexec '${escapedNode}' '${escapedCli}' "$@"\n`, 'utf8');
	chmodSync(wrapper, 0o755);
}

/** Create an isolated synthetic Atlas project, linked workspace and disposable registry. */
export function createDemoFixture(): DemoFixture {
	const rawRoot = mkdtempSync(join(tmpdir(), 'lore-demo-'));
	const root = realpathSync.native(rawRoot);
	const projectDir = join(root, 'atlas');
	const docsRoot = join(projectDir, 'docs');
	const policyPath = join(projectDir, 'lore.config.json');
	const workspaceDir = join(root, 'atlas-web');
	const xdgConfigHome = join(root, 'config');
	const emptyXdgConfigHome = join(root, 'config-empty');
	const binDir = join(root, 'bin');

	mkdirSync(docsRoot, { recursive: true });
	mkdirSync(workspaceDir, { recursive: true });
	mkdirSync(emptyXdgConfigHome, { recursive: true });
	writeFileSync(policyPath, `${JSON.stringify(SYNTHETIC_POLICY, null, 2)}\n`, 'utf8');
	writeFiles(docsRoot, SYNTHETIC_DOCS);

	const registryDir = join(xdgConfigHome, 'lore');
	initializeRegistry(registryDir);
	addProject(registryDir, {
		id: 'atlas',
		policyPath,
		readOnly: true,
		repositories: [workspaceDir],
	});

	const cliMain = resolve(import.meta.dirname, '../../src/cli/main.ts');
	writeLoreWrapper(binDir, cliMain);

	return {
		root,
		projectDir,
		policyPath,
		docsRoot,
		workspaceDir,
		xdgConfigHome,
		emptyXdgConfigHome,
		binDir,
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}
