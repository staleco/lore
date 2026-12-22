import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { invalidCommitSubjects } from '../../scripts/ci/check-commits.ts';
import {
	checkMarkdownLinks,
	checkNodeParity,
	checkVersionParity,
	checkWorkflowPins,
} from '../../scripts/ci/check-hygiene.ts';
import { extractReleaseNotes } from '../../scripts/release/extract-release-notes.ts';
import {
	type DockerResult,
	type DockerRunner,
	smokeContainer,
} from '../../scripts/container/smoke-container.ts';
import { syncWorkspaceVersions } from '../../scripts/release/sync-workspace-versions.ts';

const tempDirs: string[] = [];

function makeTempRepo(files: Record<string, string>): string {
	const dir = mkdtempSync(join(tmpdir(), 'lore-ci-test-'));
	tempDirs.push(dir);
	for (const [relativePath, content] of Object.entries(files)) {
		const target = join(dir, relativePath);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('check-hygiene', () => {
	const PIN = 'a'.repeat(40);

	it('accepts SHA-pinned workflows and composite actions with top-level permissions', () => {
		const root = makeTempRepo({
			'.github/workflows/ci.yml': [
				'permissions:',
				'  contents: read',
				'jobs:',
				'  test:',
				'    steps:',
				`      - uses: actions/checkout@${PIN}`,
				'      - uses: ./.github/actions/setup',
				'      - uses: docker://alpine:3.20',
			].join('\n'),
			'.github/actions/setup/action.yml': [
				'runs:',
				'  using: composite',
				'  steps:',
				`    - uses: actions/setup-node@${PIN}`,
			].join('\n'),
		});
		expect(checkWorkflowPins(root)).toEqual([]);
	});

	it('flags missing permissions and unpinned actions in workflows and composite actions', () => {
		const root = makeTempRepo({
			'.github/workflows/ci.yml': 'jobs:\n  test:\n    steps:\n      - uses: actions/checkout@v6\n',
			'.github/actions/setup/action.yml': 'runs:\n  steps:\n    - uses: pnpm/action-setup@v5\n',
		});
		expect(checkWorkflowPins(root)).toEqual([
			'.github/workflows/ci.yml: missing top-level permissions',
			'.github/workflows/ci.yml:4: unpinned action actions/checkout@v6',
			'.github/actions/setup/action.yml:3: unpinned action pnpm/action-setup@v5',
		]);
	});

	it('enforces .node-version parity with Dockerfile base image', () => {
		const ok = makeTempRepo({
			'.node-version': '24.20.0\n',
			Dockerfile: 'FROM node:24.20.0-slim\nWORKDIR /app\n',
		});
		expect(checkNodeParity(ok)).toEqual([]);

		const mismatch = makeTempRepo({
			'.node-version': '24.20.0\n',
			Dockerfile: 'FROM node:24.19.0-slim\n',
		});
		expect(checkNodeParity(mismatch)).toEqual([
			'Dockerfile Node version (24.19.0) does not match .node-version (24.20.0)',
		]);
	});

	it('verifies workspace manifest version parity and private flags', () => {
		const ok = makeTempRepo({
			'package.json': JSON.stringify({ name: '@staleco/lore', version: '0.1.0', private: true }),
			'packages/lore-tui/package.json': JSON.stringify({
				name: '@staleco/lore-tui',
				version: '0.1.0',
				private: true,
			}),
			'site/package.json': JSON.stringify({
				name: '@staleco/lore-site',
				version: '0.1.0',
				private: true,
			}),
		});
		expect(checkVersionParity(ok)).toEqual([]);

		const bad = makeTempRepo({
			'package.json': JSON.stringify({ name: '@staleco/lore', version: '0.2.0', private: true }),
			'packages/lore-tui/package.json': JSON.stringify({
				name: '@staleco/lore-tui',
				version: '0.1.0',
				private: true,
			}),
			'site/package.json': JSON.stringify({
				name: '@staleco/lore-site',
				version: '0.2.0',
				private: false,
			}),
		});
		expect(checkVersionParity(bad)).toEqual([
			'packages/lore-tui/package.json version (0.1.0) does not match package.json (0.2.0)',
			'site/package.json must remain private: true',
		]);
	});

	it('verifies relative Markdown links while ignoring external URLs and fenced code', () => {
		const root = makeTempRepo({
			'README.md': [
				'See [guide](docs/guide.md#intro) and [web](https://example.com).',
				'```md',
				'[ignored](docs/missing-in-code.md)',
				'```',
			].join('\n'),
			'docs/guide.md': 'Broken [ref](missing.md) and [mail](mailto:dev@example.com).\n',
			'packages/docs-public/README.md': '[Developer](../../docs/guide.md) and [guide](missing.md)',
		});
		expect(checkMarkdownLinks(root)).toEqual([
			'Broken relative Markdown link: docs/guide.md -> missing.md',
			'Broken relative Markdown link: packages/docs-public/README.md -> missing.md',
		]);
	});
});

describe('check-commits', () => {
	it('reports only non-Conventional Commit subjects', () => {
		const invalid = invalidCommitSubjects([
			{ sha: '1111111aaaa', subject: 'feat(ci): add hygiene script' },
			{ sha: '2222222bbbb', subject: 'fix!: drop legacy flag' },
			{ sha: '3333333cccc', subject: 'update stuff' },
			{ sha: '4444444dddd', subject: 'feat(CI): uppercase scope' },
		]);
		expect(invalid).toEqual(['3333333 update stuff', '4444444 feat(CI): uppercase scope']);
	});
});

describe('extract-release-notes', () => {
	const changelog = [
		'# Changelog',
		'',
		'## v0.2.0 (2026-12-18)',
		'',
		'- Added CI consolidation.',
		'',
		'## v0.1.0 (2026-12-10)',
		'',
		'- Initial release.',
	].join('\n');

	it('extracts the matching version section', () => {
		expect(extractReleaseNotes(changelog, '0.2.0')).toBe(
			'## v0.2.0 (2026-12-18)\n\n- Added CI consolidation.',
		);
	});

	it('falls back when no matching section exists', () => {
		expect(extractReleaseNotes(changelog, '9.9.9')).toBe('Release v9.9.9');
	});

	it('pins release notes to the exact stable snapshot even for a custom domain', () => {
		for (const url of ['https://example.org/lore/', 'https://docs.example.org/']) {
			const notes = extractReleaseNotes(changelog, '0.2.0', url);
			expect(notes).toContain(`[Documentation for v0.2.0](${url}v0.2.0/)`);
			expect(notes).not.toContain('Initial release');
		}
		expect(() => extractReleaseNotes(changelog, '0.2.0', 'http://example.org/')).toThrow();
		expect(() => extractReleaseNotes(changelog, '0.2.0', 'https://example.org/next/')).toThrow();
	});

	it('links to the permanent release beside the public docs library', () => {
		const notes = extractReleaseNotes(changelog, '0.2.0', 'https://lore.staleco.com/docs');
		expect(notes).toContain('[Documentation for v0.2.0](https://lore.staleco.com/v0.2.0/)');
	});
});

describe('sync-workspace-versions', () => {
	it('syncs drifted workspace manifests to match root package.json and is idempotent', () => {
		const root = makeTempRepo({
			'package.json': JSON.stringify({ name: '@staleco/lore', version: '0.1.0', private: true }),
			'packages/lore-tui/package.json': JSON.stringify({
				name: '@staleco/lore-tui',
				version: '0.0.0',
				private: true,
			}),
			'site/package.json': JSON.stringify({
				name: '@staleco/lore-site',
				version: '0.0.0',
				private: true,
			}),
		});

		expect(syncWorkspaceVersions(root, { check: true })).toEqual({
			version: '0.1.0',
			updated: ['packages/lore-tui/package.json', 'site/package.json'],
		});
		expect(syncWorkspaceVersions(root)).toEqual({
			version: '0.1.0',
			updated: ['packages/lore-tui/package.json', 'site/package.json'],
		});
		expect(
			JSON.parse(readFileSync(join(root, 'packages/lore-tui/package.json'), 'utf8')).version,
		).toBe('0.1.0');
		expect(JSON.parse(readFileSync(join(root, 'site/package.json'), 'utf8')).version).toBe('0.1.0');
		expect(checkVersionParity(root)).toEqual([]);
		expect(syncWorkspaceVersions(root)).toEqual({ version: '0.1.0', updated: [] });
	});

	it('rejects invalid root semver strings', () => {
		const root = makeTempRepo({
			'package.json': JSON.stringify({ name: '@staleco/lore', version: 'not-semver' }),
			'packages/lore-tui/package.json': JSON.stringify({ version: '0.0.0', private: true }),
			'site/package.json': JSON.stringify({ version: '0.0.0', private: true }),
		});
		expect(() => syncWorkspaceVersions(root)).toThrow('Invalid root package.json version');
	});
});

describe('smoke-container', () => {
	type SmokeStep = 'version' | 'doctor' | 'mcp' | 'stray';

	function makeRunner(overrides: Partial<Record<SmokeStep, DockerResult>> = {}): DockerRunner {
		const table: Record<SmokeStep, DockerResult> = {
			version: { status: 0, stdout: 'lore 1.2.3\n', stderr: '' },
			doctor: {
				status: 0,
				stdout: 'PASS  Node.js runtime\nPASS  Local MCP entrypoint\n',
				stderr: '',
			},
			mcp: { status: 1, stdout: '', stderr: 'Missing binding\n' },
			stray: { status: 0, stdout: '', stderr: '' },
			...overrides,
		};
		return (args) => {
			if (args.includes('version')) return table.version;
			if (args.includes('doctor')) return table.doctor;
			if (args.includes('/app/src/mcp/server.ts')) return table.mcp;
			return table.stray;
		};
	}

	it('passes when all read-only container checks succeed', () => {
		expect(() =>
			smokeContainer({
				image: 'lore:smoke',
				expectedVersion: '1.2.3',
				runDocker: makeRunner(),
			}),
		).not.toThrow();
	});

	it('fails on version mismatch, MCP stdout leakage or stray files', () => {
		expect(() =>
			smokeContainer({
				image: 'lore:smoke',
				expectedVersion: '1.2.3',
				runDocker: makeRunner({ version: { status: 0, stdout: 'lore 0.0.0\n', stderr: '' } }),
			}),
		).toThrow('version check');

		expect(() =>
			smokeContainer({
				image: 'lore:smoke',
				expectedVersion: '1.2.3',
				runDocker: makeRunner({ mcp: { status: 1, stdout: 'leak', stderr: '' } }),
			}),
		).toThrow('empty stdout');

		expect(() =>
			smokeContainer({
				image: 'lore:smoke',
				expectedVersion: '1.2.3',
				runDocker: makeRunner({ stray: { status: 0, stdout: '/app/src/a.test.ts\n', stderr: '' } }),
			}),
		).toThrow('unexpected files');
	});
});
