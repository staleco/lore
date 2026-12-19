import type { SiteSmokeReport, SmokeFormat } from './types.ts';

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	return `${(bytes / 1024).toFixed(1)} KiB`;
}

function renderTextReport(report: SiteSmokeReport): string {
	const status = report.ok ? 'PASS' : 'FAIL';
	const lines: string[] = [
		`${status}  Site smoke check — ${report.target}`,
		`Pages: ${report.checkedPages} | Assets: ${report.checkedAssets} | p50: ${report.p50Ms} ms | p95: ${report.p95Ms} ms | Total: ${report.durationMs} ms`,
	];

	if (report.maxBytes) {
		lines.push(`Largest payload: ${formatBytes(report.maxBytes.bytes)} (${report.maxBytes.url})`);
	}

	if (report.findings.length > 0) {
		lines.push('', `Findings (${report.findings.length}):`);
		for (const finding of report.findings) {
			const via = finding.referrer ? ` (from ${finding.referrer})` : '';
			lines.push(`- [${finding.kind}] ${finding.url}${via}: ${finding.message}`);
		}
	}

	if (report.gitHints.length > 0) {
		lines.push('', 'Recent commits on related source files:');
		for (const hint of report.gitHints) {
			lines.push(`- ${hint.path}: ${hint.commits.join(' | ')}`);
		}
	}

	return `${lines.join('\n')}\n`;
}

function renderMarkdownReport(report: SiteSmokeReport): string {
	const badge = report.ok ? 'PASS' : 'FAIL';
	const lines: string[] = [
		`## Site Smoke Report (${badge})`,
		'',
		`- **Target:** \`${report.target}\``,
		`- **Base path:** \`${report.base}\``,
		`- **Coverage:** ${report.checkedPages} pages, ${report.checkedAssets} assets`,
		`- **Latency:** p50 \`${report.p50Ms} ms\`, p95 \`${report.p95Ms} ms\` (total \`${report.durationMs} ms\`)`,
	];

	if (report.maxBytes) {
		lines.push(
			`- **Largest payload:** ${formatBytes(report.maxBytes.bytes)} (\`${report.maxBytes.url}\`)`,
		);
	}

	if (report.findings.length === 0) {
		lines.push('', 'All HTTP, subpath, asset, DOM, anchor and hygiene checks passed.');
		return `${lines.join('\n')}\n`;
	}

	lines.push(
		'',
		`### Findings (${report.findings.length})`,
		'',
		'| Kind | URL | Referrer | Details |',
		'| --- | --- | --- | --- |',
	);
	for (const finding of report.findings) {
		const ref = finding.referrer ? `\`${finding.referrer}\`` : '—';
		const msg = finding.message.replaceAll('|', '\\|');
		lines.push(`| \`${finding.kind}\` | \`${finding.url}\` | ${ref} | ${msg} |`);
	}

	lines.push('', '### Reproduce', '', '```sh', report.reproCommand, '```');

	if (report.gitHints.length > 0) {
		lines.push('', '### Likely owning changes');
		for (const hint of report.gitHints) {
			lines.push(`- \`${hint.path}\``);
			for (const commit of hint.commits) {
				lines.push(`  - ${commit}`);
			}
		}
	}

	return `${lines.join('\n')}\n`;
}

/** Format a SiteSmokeReport as terminal text, regression-ticket Markdown, or strict JSON. */
export function formatSmokeReport(report: SiteSmokeReport, format: SmokeFormat): string {
	if (format === 'json') return `${JSON.stringify(report, null, 2)}\n`;
	if (format === 'markdown') return renderMarkdownReport(report);
	return renderTextReport(report);
}
