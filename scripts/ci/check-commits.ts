import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export interface CommitEntry {
	readonly sha: string;
	readonly subject: string;
}

export const CONVENTIONAL_COMMIT_PATTERN =
	/^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([a-z0-9][a-z0-9._/-]*\))?!?: \S/;

/** Return formatted summaries for any non-Conventional Commit subjects. */
export function invalidCommitSubjects(entries: readonly CommitEntry[]): string[] {
	const invalid: string[] = [];
	for (const { sha, subject } of entries) {
		if (!CONVENTIONAL_COMMIT_PATTERN.test(subject)) {
			invalid.push(`${sha.slice(0, 7)} ${subject}`);
		}
	}
	return invalid;
}

/** Read non-merge commit subjects in the inclusive-exclusive range base..head. */
export function readCommitRange(base: string, head: string, cwd?: string): CommitEntry[] {
	const output = execFileSync(
		'git',
		['log', '--no-merges', '--format=%H%x1f%s', `${base}..${head}`],
		{ cwd, encoding: 'utf8' },
	).trim();
	if (!output) return [];
	return output.split('\n').map((line) => {
		const [sha = '', subject = ''] = line.split('\x1f');
		return { sha, subject };
	});
}

function parseRange(argv: readonly string[]): { readonly base: string; readonly head: string } {
	let base = process.env.BASE_SHA ?? '';
	let head = process.env.HEAD_SHA ?? '';
	for (let index = 0; index < argv.length; index += 2) {
		const flag = argv[index];
		const value = argv[index + 1];
		if (flag === '--base' && value) base = value;
		else if (flag === '--head' && value) head = value;
		else throw new Error('Usage: node scripts/ci/check-commits.ts --base <sha> --head <sha>');
	}
	if (!base || !head) {
		throw new Error('Missing commit range: provide --base/--head or BASE_SHA/HEAD_SHA.');
	}
	return { base, head };
}

function main(): void {
	let range: { readonly base: string; readonly head: string };
	try {
		range = parseRange(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	const invalid = invalidCommitSubjects(readCommitRange(range.base, range.head));
	if (invalid.length > 0) {
		process.stderr.write(`Non-Conventional Commit subjects found:\n${invalid.join('\n')}\n`);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
