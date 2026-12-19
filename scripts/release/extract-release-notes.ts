import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Extract the markdown section for a release version from CHANGELOG.md, or a fallback title. */
export function extractReleaseNotes(markdown: string, version: string): string {
	const escaped = version.replaceAll('.', '\\.');
	const pattern = new RegExp(`^## v?${escaped}\\b[\\s\\S]*?(?=^## |$(?!\\n))`, 'm');
	const match = markdown.match(pattern);
	return match ? match[0].trim() : `Release v${version}`;
}

interface CliArgs {
	readonly version: string;
	readonly out: string;
	readonly changelog: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
	let version = '';
	let out = '';
	let changelog = 'CHANGELOG.md';
	for (let index = 0; index < argv.length; index += 2) {
		const flag = argv[index];
		const value = argv[index + 1];
		if (flag === '--version' && value) version = value;
		else if (flag === '--out' && value) out = value;
		else if (flag === '--changelog' && value) changelog = value;
		else {
			throw new Error(
				'Usage: node scripts/release/extract-release-notes.ts --version <semver> --out <path> [--changelog <path>]',
			);
		}
	}
	if (!version || !out) {
		throw new Error('Missing required arguments: --version and --out are required.');
	}
	return { version, out, changelog };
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
	writeFileSync(args.out, `${extractReleaseNotes(markdown, args.version)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
