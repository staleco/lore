import type { Finding } from '../diagnostics/doctor.ts';

/** Render the checks and counts separately from actionable stderr guidance. */
export function doctorLines(checks: Finding[]) {
	const totals = { PASS: 0, WARN: 0, FAIL: 0 };
	const lines = checks.map(({ level, label }) => {
		totals[level]++;
		return `${level}  ${label}`;
	});
	return [
		'Lore Doctor',
		...lines,
		`Passed: ${totals.PASS} · Warnings: ${totals.WARN} · Failures: ${totals.FAIL}`,
	];
}
