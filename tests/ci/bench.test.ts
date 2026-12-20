import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { runBench } from '../../scripts/bench/engine.ts';

it('runs synthetic benchmarks with structured metrics and cleans up disposable temp trees', async () => {
	const before = new Set(readdirSync(tmpdir()).filter((entry) => entry.startsWith('lore-bench-')));
	const report = await runBench({
		docs: 12,
		iterations: 2,
		registryProjects: 10,
		linksPerProject: 2,
	});
	const after = readdirSync(tmpdir()).filter((entry) => entry.startsWith('lore-bench-'));
	expect(after.filter((entry) => !before.has(entry))).toEqual([]);
	expect(report.docs).toBe(12);
	expect(report.registryLinks).toBe(20);
	expect(report.metrics.length).toBe(11);
	expect(report.metrics.some((m) => m.name === 'audit_docs')).toBe(true);
	for (const metric of report.metrics) {
		expect(metric.medianMs).toBeGreaterThanOrEqual(0);
		expect(metric.p95Ms).toBeGreaterThanOrEqual(metric.medianMs);
		expect(metric.samples).toBeGreaterThanOrEqual(1);
	}
}, 15_000);
