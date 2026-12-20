import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { loadPolicy } from '../policy/loadPolicy.ts';
import { validatePolicy } from '../policy/validation.ts';
import { run } from './run.ts';

const tempDirs: string[] = [];

function disposableDir(): string {
	const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lore-policy-cli-')));
	tempDirs.push(dir);
	return dir;
}

async function execCli(argv: readonly string[]) {
	return run(argv, Readable.from([]), new AbortController().signal);
}

afterEach(() => {
	while (tempDirs.length) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('lore policy template', () => {
	it('emits a valid flat starter policy by default and round-trips through loadPolicy and policy check', async () => {
		const out = await execCli(['policy', 'template']);
		expect(out.code).toBe(0);
		expect(out.stderr).toBe('');
		const raw = JSON.parse(out.stdout) as Record<string, unknown>;
		const validated = validatePolicy(raw);
		expect(validated.docsRoot).toBe('./docs');
		expect(validated.policy.adr).toEqual({
			directory: 'decisions',
			digits: 4,
			bucketSize: null,
		});

		const base = disposableDir();
		const docsRoot = join(base, 'docs');
		mkdirSync(join(docsRoot, 'decisions'), { recursive: true });
		writeFileSync(
			join(docsRoot, 'decisions', '0001-start.md'),
			'---\ntitle: Start\nstatus: accepted\n---\nHello.\n',
		);
		const policyPath = join(base, 'lore.config.json');
		writeFileSync(policyPath, out.stdout);

		const loaded = loadPolicy(policyPath);
		expect(loaded.docsRoot).toBe(docsRoot);

		const checked = await execCli(['policy', 'check', '--config', policyPath]);
		expect(checked.code).toBe(0);
		expect(checked.stderr).toBe('');
		expect(checked.stdout).toContain('Policy: verified');
		expect(checked.stdout).toContain('Documents: 1');
		expect(checked.stdout).toContain('ADR directory: decisions (4 digits, flat)');
		expect(checked.stdout).toContain('Next ADR: 0002 (decisions/0002-)');
		expect(checked.stdout).not.toContain(base);
	});

	it('supports custom relative --docs-root, --bucket-size, --flat, and --json wrapper', async () => {
		const bucketed = await execCli([
			'policy',
			'template',
			'--docs-root',
			'./documentation/',
			'--bucket-size',
			'25',
		]);
		expect(bucketed.code).toBe(0);
		const parsed = JSON.parse(bucketed.stdout) as {
			docsRoot: string;
			adr: {
				directory: string;
				digits: number;
				bucketSize: number;
				firstBucketStartsAtZero: boolean;
			};
		};
		expect(parsed.docsRoot).toBe('./documentation');
		expect(parsed.adr).toEqual({
			directory: 'decisions',
			digits: 4,
			bucketSize: 25,
			firstBucketStartsAtZero: true,
		});
		expect(() => validatePolicy(parsed)).not.toThrow();

		const wrapped = await execCli(['policy', 'template', '--flat', '--json']);
		expect(wrapped.code).toBe(0);
		expect(wrapped.stderr).toBe('');
		const body = JSON.parse(wrapped.stdout) as {
			suggestedFileName: string;
			policy: Record<string, unknown>;
		};
		expect(body.suggestedFileName).toBe('lore.config.json');
		expect(validatePolicy(body.policy).policy.adr.bucketSize).toBeNull();
	});

	it('rejects conflicting, invalid, or unsafe template options with exit 2', async () => {
		for (const argv of [
			['policy'],
			['policy', 'unknown'],
			['policy', 'template', '--flat', '--bucket-size', '25'],
			['policy', 'template', '--bucket-size', '0'],
			['policy', 'template', '--bucket-size', '-10'],
			['policy', 'template', '--bucket-size', 'abc'],
			['policy', 'template', '--docs-root', '/abs/docs'],
			['policy', 'template', '--docs-root', '../docs'],
			['policy', 'template', '--docs-root', 'docs/../other'],
			['policy', 'template', '--docs-root', '.'],
			['policy', 'template', '--docs-root', './'],
			['policy', 'template', '--docs-root', 'docs\\nested'],
			['policy', 'template', '--docs-root', '   '],
			['policy', 'template', 'extra'],
		]) {
			const out = await execCli(argv);
			expect(out.code, argv.join(' ')).toBe(2);
			expect(out.stdout, argv.join(' ')).toBe('');
			expect(out.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	});
});

describe('lore policy check', () => {
	it('returns sanitized JSON metadata on exit 0 and verifies --root', async () => {
		const base = disposableDir();
		const docsRoot = join(base, 'docs');
		mkdirSync(join(docsRoot, 'decisions', '000-025'), { recursive: true });
		mkdirSync(join(docsRoot, 'guides'), { recursive: true });
		writeFileSync(
			join(docsRoot, 'decisions', '000-025', '0003-cache.md'),
			'---\ntitle: Cache\nstatus: accepted\n---\nBody.\n',
		);
		writeFileSync(join(docsRoot, 'guides', 'intro.md'), '# Intro\n');
		const tmpl = await execCli(['policy', 'template', '--bucket-size', '25']);
		const policyPath = join(base, 'lore.config.json');
		writeFileSync(policyPath, tmpl.stdout);

		const out = await execCli([
			'policy',
			'check',
			'--config',
			policyPath,
			'--root',
			docsRoot,
			'--json',
		]);
		expect(out.code).toBe(0);
		expect(out.stderr).toBe('');
		expect(out.stdout).not.toContain(base);
		expect(JSON.parse(out.stdout)).toEqual({
			valid: true,
			state: 'verified',
			totalDocs: 2,
			categories: [
				{
					name: 'decisions',
					docCount: 1,
					description: 'Architecture decision records and their rationale.',
				},
				{
					name: 'guides',
					docCount: 1,
					description: 'Onboarding, setup and troubleshooting walkthroughs.',
				},
			],
			adr: {
				directory: 'decisions',
				digits: 4,
				bucketSize: 25,
				next: {
					highestNumber: '0003',
					nextNumber: '0004',
					bucketDirectory: 'decisions/000-025',
					suggestedPathPrefix: 'decisions/000-025/0004-',
				},
			},
			conventionsCount: 2,
			allowedExtensions: ['.md'],
			excludedPathsCount: 0,
		});
	});

	it('fails closed with exit 1, empty stdout, and sanitized stderr on invalid or unavailable policies', async () => {
		const base = disposableDir();
		const docsRoot = join(base, 'docs');
		const otherRoot = join(base, 'other');
		mkdirSync(docsRoot, { recursive: true });
		mkdirSync(otherRoot, { recursive: true });
		const tmpl = (await execCli(['policy', 'template'])).stdout;

		const missing = await execCli([
			'policy',
			'check',
			'--config',
			join(base, 'missing.json'),
			'--json',
		]);
		expect(missing.code).toBe(1);
		expect(missing.stdout).toBe('');
		expect(missing.stderr).toContain('not found');
		expect(missing.stderr).not.toContain(base);

		const invalidPath = join(base, 'bad.json');
		writeFileSync(invalidPath, '{not json');
		const invalid = await execCli(['policy', 'check', '--config', invalidPath]);
		expect(invalid.code).toBe(1);
		expect(invalid.stdout).toBe('');
		expect(invalid.stderr).toContain('failed validation');
		expect(invalid.stderr).not.toContain(base);

		const oversizedPath = join(base, 'big.json');
		writeFileSync(oversizedPath, ' '.repeat(1024 * 1024 + 16));
		const oversized = await execCli(['policy', 'check', '--config', oversizedPath]);
		expect(oversized.code).toBe(1);
		expect(oversized.stdout).toBe('');
		expect(oversized.stderr).toContain('1 MiB');
		expect(oversized.stderr).not.toContain(base);

		const insidePath = join(docsRoot, 'lore.config.json');
		writeFileSync(insidePath, JSON.stringify({ ...JSON.parse(tmpl), docsRoot: '.' }));
		const inside = await execCli(['policy', 'check', '--config', insidePath]);
		expect(inside.code).toBe(1);
		expect(inside.stdout).toBe('');
		expect(inside.stderr).not.toContain(base);

		const validPath = join(base, 'lore.config.json');
		writeFileSync(validPath, tmpl);
		const conflict = await execCli(['policy', 'check', '--config', validPath, '--root', otherRoot]);
		expect(conflict.code).toBe(1);
		expect(conflict.stdout).toBe('');
		expect(conflict.stderr).toContain('does not match --root');
		expect(conflict.stderr).not.toContain(base);

		const missingDocsPolicy = join(base, 'missing-docs.json');
		writeFileSync(
			missingDocsPolicy,
			JSON.stringify({ ...JSON.parse(tmpl), docsRoot: './no-such-docs' }),
		);
		const unavailable = await execCli(['policy', 'check', '--config', missingDocsPolicy]);
		expect(unavailable.code).toBe(1);
		expect(unavailable.stdout).toBe('');
		expect(unavailable.stderr).toContain('unavailable');
		expect(unavailable.stderr).not.toContain(base);
	});

	it('rejects missing or non-absolute --config / --root options with exit 2', async () => {
		const base = disposableDir();
		const policyPath = join(base, 'lore.config.json');
		for (const argv of [
			['policy', 'check'],
			['policy', 'check', '--config', 'relative/lore.config.json'],
			['policy', 'check', '--config', policyPath, '--root', './docs'],
			['policy', 'check', '--config', policyPath, '--unknown'],
			['policy', 'check', '--config', policyPath, 'extra'],
		]) {
			const out = await execCli(argv);
			expect(out.code, argv.join(' ')).toBe(2);
			expect(out.stdout, argv.join(' ')).toBe('');
			expect(out.stderr.trim(), argv.join(' ')).not.toBe('');
		}
	});
});
