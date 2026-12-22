import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { documentationUrl } from '../docs/snapshots/provenance.ts';

/** Extract the markdown section for a release version from CHANGELOG.md, or a fallback title. */
export function extractReleaseNotes(markdown: string, version: string, docsUrl?: string): string {
	const escaped = version.replaceAll('.', '\\.');
	const pattern = new RegExp(`^## v?${escaped}\\b[\\s\\S]*?(?=^## |$(?!\\n))`, 'm');
	const match = markdown.match(pattern);
	const notes = match ? match[0].trim() : `Release v${version}`;
	if (!docsUrl) return notes;
	const tag = `v${version}`;
	return `${notes}\n\n[Documentation for ${tag}](${documentationUrl(docsUrl, tag).href})`;
}

interface CliArgs {
	readonly version: string;
	readonly out: string;
	readonly changelog: string;
	readonly docsUrl?: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
	let version = '';
	let out = '';
	let changelog = 'CHANGELOG.md';
	let docsUrl = '';
	for (let index = 0; index < argv.length; index += 2) {
		const flag = argv[index];
		const value = argv[index + 1];
		if (flag === '--version' && value) version = value;
		else if (flag === '--out' && value) out = value;
		else if (flag === '--changelog' && value) changelog = value;
		else if (flag === '--docs-url' && value) docsUrl = value;
		else {
			throw new Error('Expected --version and --out, optionally --changelog and --docs-url.');
		}
	}
	if (!version || !out) {
		throw new Error('Missing required arguments: --version and --out are required.');
	}
	return { version, out, changelog, docsUrl };
}

function main(): void {
	let args: CliArgs;
	try {
		args = parseArgs(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	const markdown = readFileSync(args.changelog, 'utf8');
	writeFileSync(args.out, `${extractReleaseNotes(markdown, args.version, args.docsUrl)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
