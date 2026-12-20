import { diagnose } from '../diagnostics/doctor.ts';
import type { Finding, Report } from '../diagnostics/types.ts';
import { SERVER_INFO } from '../version.ts';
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

function diagnosticJson(command: 'doctor' | 'status', report: Report, checks: readonly Finding[]) {
	const ok = !checks.some((check) => check.level === 'FAIL');
	const base = {
		command,
		cli: { name: SERVER_INFO.name, version: SERVER_INFO.version },
		ok,
		installation: report.installation,
		binding: report.binding,
		registry: report.registry ?? null,
		client: report.client ?? null,
		probe: report.probe,
		agreement: report.agreement,
	};
	if (command === 'status') return base;
	const totals = { PASS: 0, WARN: 0, FAIL: 0 };
	for (const check of checks) totals[check.level]++;
	return { ...base, checks, totals };
}

/** A completed report may contain failed checks. Keep recovery steps on stderr. */
export function render(command: 'doctor' | 'status', report: Report, json = false): Output {
	const checks = diagnose(report);
	const advice = checks.flatMap((check) =>
		check.advice ? [`${check.level}: ${check.label}. ${check.advice}\n`] : [],
	);
	const code = checks.some((check) => check.level === 'FAIL') ? 1 : 0;
	if (json) {
		return {
			code,
			stdout: formatJson(diagnosticJson(command, report, checks)),
			stderr: advice.join(''),
		};
	}
	const lines = statusLines(report);
	if (command === 'doctor') lines.push('', ...doctorLines(checks));
	return {
		code,
		stdout: `${lines.join('\n')}\n`,
		stderr: advice.join(''),
	};
}
