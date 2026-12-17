import { expect, it } from 'vitest';
import { diagnose } from './doctor.ts';
import type { Report } from './types.ts';

const LOCAL: Report = {
	installation: { runtime: '24.0.0', compatible: true, entrypoint: true },
	binding: 'unspecified',
	probe: { state: 'untested' },
	agreement: 'unknown',
};

it('does not suggest an explicit policy fallback after an unknown named target', () => {
	const findings = diagnose({
		...LOCAL,
		binding: 'unresolved project',
		registry: { id: 'atlas', state: 'failed', problem: 'unknown' },
	});
	const problems = findings.filter((check) => check.level !== 'PASS');
	expect(problems).toHaveLength(1);
	expect(problems[0]).toMatchObject({ level: 'FAIL', label: 'Registry binding: unknown' });
	expect(problems[0]?.advice).toContain('lore project list');
	expect(problems[0]?.advice).toContain('lore project add ID --config PATH');
	expect(findings.some((check) => check.level === 'WARN')).toBe(false);
	expect(JSON.stringify(findings)).not.toContain('Project binding:');
	expect(JSON.stringify(findings)).not.toContain('Supply --config');
});

it('provides a useful local report without manufacturing a project or failing on an absent target', () => {
	const findings = diagnose(LOCAL);
	expect(findings.some((item) => item.level === 'FAIL')).toBe(false);
	expect(findings.find((item) => item.level === 'WARN')?.advice).toContain('--config');
});

it('explains an exhausted preview separately from failure to initialize', () => {
	const findings = diagnose({
		...LOCAL,
		binding: 'verified',
		probe: {
			state: 'failed',
			issue: 'preview',
			protocol: '2025-06-18',
			tools: 5,
		},
	});
	expect(findings.find((check) => check.label.includes('initialization'))?.level).toBe('PASS');
	expect(findings.find((check) => check.level === 'FAIL')?.advice).toContain('ADR');
});
