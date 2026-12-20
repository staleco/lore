import { diagnose } from '../diagnostics/doctor.ts';
import type { Report } from '../diagnostics/types.ts';
import { doctorLines } from './doctor.ts';
import { statusLines } from './status.ts';

export interface Output {
	readonly code: 0 | 1 | 2;
	readonly stdout: string;
	readonly stderr: string;
}

/** Format one deterministic UTF-8 JSON object for opt-in --json CLI output. */
export function formatJson(value: unknown): string {
	return `${JSON.stringify(value, null, 2)}\n`;
}

/** A completed report may contain failed checks. Keep recovery steps on stderr. */
export function render(command: 'doctor' | 'status', report: Report): Output {
	const checks = diagnose(report);
	const lines = statusLines(report);
	if (command === 'doctor') lines.push('', ...doctorLines(checks));
	const advice = checks.flatMap((check) =>
		check.advice ? [`${check.level}: ${check.label}. ${check.advice}\n`] : [],
	);
	return {
		code: checks.some((check) => check.level === 'FAIL') ? 1 : 0,
		stdout: `${lines.join('\n')}\n`,
		stderr: advice.join(''),
	};
}
