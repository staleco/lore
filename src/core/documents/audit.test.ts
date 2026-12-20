import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { createProjectSession } from '../../projects/projectSession.ts';
import { createDocumentEngine } from '../documentEngine.ts';
import { auditDocuments } from './audit.ts';

describe('auditDocuments', () => {
	it('reports ok=true with zero findings for a clean documentation tree', () => {
		const project = syntheticProject('Atlas');
		project.seed(
			'README.md',
			'# Atlas\n\nSee [Guide](guides/setup.md) and [ADR](decisions/000-025/0001-start.md#context).\n',
		);
		project.seed(
			'guides/setup.md',
			'---\ntitle: Setup\nstatus: active\n---\nBack to [index](../README.md) or [external](https://example.com) and `#local`.\n',
		);
		project.seed(
			'decisions/000-025/0001-start.md',
			'---\nnumber: "0001"\ntitle: Start\nstatus: accepted\n---\n## Context\n\nSee `not a [broken](missing.md) link`.\n\n```md\n[also skipped](missing-in-fence.md)\n```\n',
		);

		const session = createProjectSession({ policyPath: project.policyPath });
		const report = createDocumentEngine(session).audit();
		expect(report).toEqual({
			ok: true,
			totalDocs: 3,
			findings: [],
			truncated: false,
			totals: { errors: 0, warnings: 0 },
		});
	});

	it('detects broken internal links, directory links, and external relative links without escaping docsRoot', () => {
		const project = syntheticProject('Atlas');
		project.seed('guides/README.md', '# Guides\n');
		project.seed(
			'guides/links.md',
			[
				'# Links',
				'Good dir: [guides](./)',
				'Bad dir: [missing-dir](../missing-dir/)',
				'Broken doc: [nope](missing.md#sec)',
				'Excluded doc: [secret](../private/secret.md)',
				'Outside root: [repo readme](../../README.md)',
				'Image ignored: ![logo](./logo.png)',
			].join('\n'),
		);
		project.seed('private/secret.md', '# Private\n');

		const session = createProjectSession({ policyPath: project.policyPath });
		const report = auditDocuments(session);
		expect(report.ok).toBe(false);
		expect(report.totals).toEqual({ errors: 3, warnings: 1 });
		expect(report.findings).toEqual([
			expect.objectContaining({
				severity: 'error',
				code: 'broken-link',
				path: 'guides/links.md',
				line: 3,
				target: '../missing-dir/',
			}),
			expect.objectContaining({
				severity: 'error',
				code: 'broken-link',
				path: 'guides/links.md',
				line: 4,
				target: 'missing.md',
			}),
			expect.objectContaining({
				severity: 'error',
				code: 'broken-link',
				path: 'guides/links.md',
				line: 5,
				target: '../private/secret.md',
			}),
			expect.objectContaining({
				severity: 'warning',
				code: 'external-relative-link',
				path: 'guides/links.md',
				line: 6,
				target: '../../README.md',
			}),
		]);
	});

	it('detects duplicate ADR numbers, frontmatter number mismatches, missing metadata, and unclosed frontmatter', () => {
		const project = syntheticProject('Atlas');
		project.seed(
			'decisions/000-025/0001-first.md',
			'---\nnumber: "0001"\ntitle: First\nstatus: accepted\n---\n# First\n',
		);
		project.seed('decisions/000-025/0001-duplicate.md', '---\nnumber: "0002"\n---\n# Duplicate\n');
		project.seed('guides/unclosed.md', '---\ntitle: Broken\n# Never closed\n');

		const session = createProjectSession({ policyPath: project.policyPath });
		const report = auditDocuments(session);
		expect(report.ok).toBe(false);
		expect(report.findings.map((f) => [f.severity, f.code, f.path])).toEqual([
			['error', 'adr-frontmatter-mismatch', 'decisions/000-025/0001-duplicate.md'],
			['warning', 'adr-missing-metadata', 'decisions/000-025/0001-duplicate.md'],
			['error', 'duplicate-adr-number', 'decisions/000-025/0001-first.md'],
			['error', 'unclosed-frontmatter', 'guides/unclosed.md'],
		]);
	});

	it('records unreadable/oversized and invalid UTF-8 files as findings instead of crashing', () => {
		const project = syntheticProject('Atlas');
		writeFileSync(
			project.policyPath,
			JSON.stringify({
				...project.policy,
				limits: { ...project.policy.limits, maxDocBytes: 64 },
			}),
		);
		project.seed('ok.md', '# Small\n');
		project.seed('too-big.md', 'x'.repeat(200));
		writeFileSync(join(project.docsRoot, 'bad-utf8.md'), Buffer.from([0xff, 0xfe, 0x00]));

		const session = createProjectSession({ policyPath: project.policyPath });
		const report = auditDocuments(session);
		expect(report.ok).toBe(false);
		expect(report.totalDocs).toBe(3);
		expect(report.findings.map((f) => [f.code, f.path])).toEqual([
			['document-unreadable', 'bad-utf8.md'],
			['document-unreadable', 'too-big.md'],
		]);
	});

	it('truncates findings while preserving exact error and warning totals', () => {
		const project = syntheticProject('Atlas');
		project.seed('links.md', '[a](m1.md)\n[b](m2.md)\n[c](m3.md)\n[d](../../outside.md)\n');
		const session = createProjectSession({ policyPath: project.policyPath });
		const report = auditDocuments(session, 2);
		expect(report.ok).toBe(false);
		expect(report.findings).toHaveLength(2);
		expect(report.truncated).toBe(true);
		expect(report.totals).toEqual({ errors: 3, warnings: 1 });
	});

	it('verifies same-file, cross-file, duplicate, and HTML anchors and reports broken anchors', () => {
		const project = syntheticProject('Atlas');
		project.seed(
			'guides/README.md',
			[
				'# Guides',
				'<a id="custom-anchor"></a>',
				'## Overview',
				'## Overview',
				'```md',
				'## Heading Inside Fence',
				'```',
			].join('\n'),
		);
		project.seed(
			'guides/setup.md',
			[
				'# Setup Guide',
				'## Install & Configure',
				'Same-file ok: [install](#install--configure) and [collapsed](#install-configure).',
				'Cross-file ok: [custom](./#custom-anchor), [dup](README.md#overview-1).',
				'Same-file broken: [nope](#missing-local).',
				'Cross-file broken: [fenced](README.md#heading-inside-fence).',
				'Dir broken: [missing-sec](./#no-such-section).',
			].join('\n'),
		);

		const session = createProjectSession({ policyPath: project.policyPath });
		const report = auditDocuments(session);
		expect(report.ok).toBe(false);
		expect(report.totals).toEqual({ errors: 3, warnings: 0 });
		expect(report.findings).toEqual([
			expect.objectContaining({
				severity: 'error',
				code: 'broken-anchor',
				path: 'guides/setup.md',
				line: 5,
				target: '#missing-local',
			}),
			expect.objectContaining({
				severity: 'error',
				code: 'broken-anchor',
				path: 'guides/setup.md',
				line: 6,
				target: 'README.md#heading-inside-fence',
			}),
			expect.objectContaining({
				severity: 'error',
				code: 'broken-anchor',
				path: 'guides/setup.md',
				line: 7,
				target: './#no-such-section',
			}),
		]);
	});
});
