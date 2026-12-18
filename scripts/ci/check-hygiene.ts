import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type HygieneScope = 'sha' | 'node-parity' | 'links';

const SCOPES: ReadonlySet<string> = new Set<HygieneScope>(['sha', 'node-parity', 'links']);
const ROOT_DOCS = ['README.md', 'CONTRIBUTING.md', 'AGENTS.md', 'SECURITY.md'] as const;

function unpinnedUses(file: string, text: string): string[] {
	const failures: string[] = [];
	for (const [index, line] of text.split('\n').entries()) {
		const match = line.match(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/);
		if (!match) continue;
		const ref = match[1];
		if (!ref || ref.startsWith('./') || ref.startsWith('docker://')) continue;
		if (!/@[0-9a-f]{40}$/.test(ref)) {
			failures.push(`${file}:${index + 1}: unpinned action ${ref}`);
		}
	}
	return failures;
}

/** Verify top-level workflow permissions and full 40-char SHA pinning across workflows and actions. */
export function checkWorkflowPins(root: string): string[] {
	const failures: string[] = [];
	const workflows = globSync('.github/workflows/*.{yml,yaml}', { cwd: root }).sort();
	for (const file of workflows) {
		const text = readFileSync(resolve(root, file), 'utf8');
		if (!/^permissions:/m.test(text)) {
			failures.push(`${file}: missing top-level permissions`);
		}
		failures.push(...unpinnedUses(file, text));
	}
	const actions = globSync('.github/actions/**/action.{yml,yaml}', { cwd: root }).sort();
	for (const file of actions) {
		const text = readFileSync(resolve(root, file), 'utf8');
		failures.push(...unpinnedUses(file, text));
	}
	return failures;
}

/** Verify Dockerfile base image matches the Node.js release pinned in .node-version. */
export function checkNodeParity(root: string): string[] {
	const expected = readFileSync(resolve(root, '.node-version'), 'utf8').trim();
	const dockerfile = readFileSync(resolve(root, 'Dockerfile'), 'utf8');
	const match = dockerfile.match(/^FROM\s+node:([0-9]+\.[0-9]+\.[0-9]+)-slim\b/m);
	if (match?.[1] === expected) return [];
	return [
		`Dockerfile Node version (${match?.[1] ?? 'missing'}) does not match .node-version (${expected})`,
	];
}

/** Verify repository-relative Markdown links across root guides and docs/. */
export function checkMarkdownLinks(root: string): string[] {
	const files = [
		...ROOT_DOCS.filter((file) => existsSync(resolve(root, file))),
		...globSync('docs/**/*.md', { cwd: root }).sort(),
	];
	const failures: string[] = [];
	for (const file of files) {
		const text = readFileSync(resolve(root, file), 'utf8').replace(/```[\s\S]*?```/g, '');
		for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
			const raw = match[1] ?? '';
			const target = raw.split('#')[0]?.trim() ?? '';
			if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue;
			if (!existsSync(resolve(root, dirname(file), target))) {
				failures.push(`Broken relative Markdown link: ${file} -> ${raw}`);
			}
		}
	}
	return failures;
}

/** Run all repository hygiene checks or a single named scope. */
export function runHygieneChecks(root: string, only?: HygieneScope): string[] {
	if (only === 'sha') return checkWorkflowPins(root);
	if (only === 'node-parity') return checkNodeParity(root);
	if (only === 'links') return checkMarkdownLinks(root);
	return [...checkWorkflowPins(root), ...checkNodeParity(root), ...checkMarkdownLinks(root)];
}

function parseScope(argv: readonly string[]): HygieneScope | undefined {
	if (argv.length === 0) return undefined;
	if (argv.length === 2 && argv[0] === '--only' && argv[1] && SCOPES.has(argv[1])) {
		return argv[1] as HygieneScope;
	}
	throw new Error('Usage: node scripts/ci/check-hygiene.ts [--only sha|node-parity|links]');
}

function main(): void {
	let scope: HygieneScope | undefined;
	try {
		scope = parseScope(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	const root = resolve(import.meta.dirname, '../..');
	const failures = runHygieneChecks(root, scope);
	if (failures.length > 0) {
		process.stderr.write(`${failures.join('\n')}\n`);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
