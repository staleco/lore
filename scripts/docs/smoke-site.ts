import { resolve } from 'node:path';
import { formatSmokeReport } from './siteSmoke/report.ts';
import { runSiteSmoke } from './siteSmoke/runner.ts';
import type { SmokeFormat, SmokeOptions } from './siteSmoke/types.ts';

export interface ParsedSmokeCli {
	readonly options: SmokeOptions;
	readonly format: SmokeFormat;
}

const VALID_FORMATS: ReadonlySet<string> = new Set<SmokeFormat>(['text', 'markdown', 'json']);

const USAGE = [
	'Usage: node scripts/docs/smoke-site.ts (--dist <dir> [--base <path>] | --url <http(s)-url>)',
	'  [--format text|markdown|json] [--timeout-ms <n>] [--max-pages <n>]',
	'  [--max-assets <n>] [--max-p95-ms <n>] [--git-hints]',
].join('\n');

function parsePositiveInt(flag: string, raw: string | undefined): number {
	if (!raw || !/^\d+$/.test(raw)) {
		throw new Error(`${flag} requires a positive integer.`);
	}
	const value = Number.parseInt(raw, 10);
	if (!Number.isSafeInteger(value) || value <= 0) {
		throw new Error(`${flag} requires a positive integer.`);
	}
	return value;
}

function requireValue(flag: string, raw: string | undefined): string {
	if (!raw || raw.startsWith('-')) {
		throw new Error(`Missing value for ${flag}.`);
	}
	return raw;
}

/** Parse and validate CLI arguments for smoke-site.ts before performing any I/O. */
export function parseSmokeCliArgs(argv: readonly string[]): ParsedSmokeCli {
	let dist: string | undefined;
	let base: string | undefined;
	let url: string | undefined;
	let format: SmokeFormat = 'text';
	let timeoutMs: number | undefined;
	let maxPages: number | undefined;
	let maxAssets: number | undefined;
	let maxP95Ms: number | undefined;
	let gitHints = false;

	for (let index = 0; index < argv.length; index++) {
		const flag = argv[index];
		if (flag === '--dist') dist = requireValue(flag, argv[++index]);
		else if (flag === '--base') base = requireValue(flag, argv[++index]);
		else if (flag === '--url') url = requireValue(flag, argv[++index]);
		else if (flag === '--format') {
			const value = requireValue(flag, argv[++index]);
			if (!VALID_FORMATS.has(value)) {
				throw new Error(`Invalid --format "${value}". Expected text, markdown or json.`);
			}
			format = value as SmokeFormat;
		} else if (flag === '--timeout-ms') timeoutMs = parsePositiveInt(flag, argv[++index]);
		else if (flag === '--max-pages') maxPages = parsePositiveInt(flag, argv[++index]);
		else if (flag === '--max-assets') maxAssets = parsePositiveInt(flag, argv[++index]);
		else if (flag === '--max-p95-ms') maxP95Ms = parsePositiveInt(flag, argv[++index]);
		else if (flag === '--git-hints') gitHints = true;
		else throw new Error(`Unknown argument: ${flag ?? ''}\n${USAGE}`);
	}

	if (dist && url) throw new Error(`Cannot combine --dist and --url.\n${USAGE}`);
	if (!dist && !url) throw new Error(`Provide either --dist or --url.\n${USAGE}`);

	const reproParts = ['node scripts/docs/smoke-site.ts'];
	if (dist) reproParts.push('--dist', dist);
	if (base) reproParts.push('--base', base);
	if (url) reproParts.push('--url', url);
	if (gitHints) reproParts.push('--git-hints');

	const options: SmokeOptions = {
		...(dist !== undefined ? { dist } : {}),
		...(base !== undefined ? { base } : {}),
		...(url !== undefined ? { url } : {}),
		...(timeoutMs !== undefined ? { timeoutMs } : {}),
		...(maxPages !== undefined ? { maxPages } : {}),
		...(maxAssets !== undefined ? { maxAssets } : {}),
		...(maxP95Ms !== undefined ? { maxP95Ms } : {}),
		gitHints,
		reproCommand: reproParts.join(' '),
	};

	return { options, format };
}

async function main(): Promise<void> {
	let parsed: ParsedSmokeCli;
	try {
		parsed = parseSmokeCliArgs(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}

	try {
		const report = await runSiteSmoke(parsed.options);
		process.stdout.write(formatSmokeReport(report, parsed.format));
		if (!report.ok) process.exitCode = 1;
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	void main();
}
