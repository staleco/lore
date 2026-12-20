import { isAbsolute } from 'node:path';
import { createDocumentEngine } from '../core/documentEngine.ts';
import { type BindingProblem, checkSession } from '../projects/verifyBinding.ts';
import { flags, UsageError } from './options.ts';
import { formatJson, type Output } from './output.ts';

const MAX_BUCKET_SIZE = 10 ** 15;
const DEFAULT_DOCS_ROOT = './docs';

const TEMPLATE_OPTIONS = {
	'docs-root': { type: 'string' },
	flat: { type: 'boolean' },
	'bucket-size': { type: 'string' },
	json: { type: 'boolean' },
} as const;

const CHECK_OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	json: { type: 'boolean' },
} as const;

export type PolicyCommand =
	| {
			readonly action: 'template';
			readonly docsRoot: string;
			readonly bucketSize: number | null;
			readonly json?: true;
	  }
	| {
			readonly action: 'check';
			readonly policyPath: string;
			readonly docsRoot?: string;
			readonly json?: true;
	  };

function display(text: string): string {
	return text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, '\uFFFD');
}

function parseDocsRoot(raw: string | undefined): string {
	if (raw === undefined) return DEFAULT_DOCS_ROOT;
	const trimmed = raw.trim();
	if (
		!trimmed ||
		trimmed.includes('\0') ||
		trimmed.includes('\\') ||
		isAbsolute(trimmed) ||
		/^[a-zA-Z]:/.test(trimmed)
	) {
		throw new UsageError(
			'Provide a relative subdirectory path for --docs-root (for example ./docs).',
		);
	}
	const cleaned = trimmed.replace(/\/+$/, '');
	const parts = cleaned.split('/');
	if (parts.some((part) => !part || part === '..') || parts.every((part) => part === '.')) {
		throw new UsageError(
			'Provide a relative subdirectory path for --docs-root without ".." or "." only.',
		);
	}
	return cleaned;
}

function parseBucketSize(raw: string): number {
	const trimmed = raw.trim();
	if (!/^[1-9]\d*$/.test(trimmed)) {
		throw new UsageError('Provide a positive integer for --bucket-size.');
	}
	const parsed = Number(trimmed);
	if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_BUCKET_SIZE) {
		throw new UsageError('Provide a positive integer for --bucket-size.');
	}
	return parsed;
}

function parseAbsoluteOption(value: string, flag: '--config' | '--root'): string {
	if (!value || !isAbsolute(value) || value.includes('\0')) {
		throw new UsageError(`Use an absolute path for ${flag}.`);
	}
	return value;
}

/** Validate `lore policy template|check` arguments before touching the filesystem. */
export function policyArguments(args: string[]): PolicyCommand {
	const [sub, ...rest] = args;
	if (sub === 'template') {
		const values = flags(rest, TEMPLATE_OPTIONS);
		if (values.flat && values['bucket-size'] !== undefined) {
			throw new UsageError('Choose either --flat or --bucket-size, not both.');
		}
		const bucketSize =
			values['bucket-size'] !== undefined ? parseBucketSize(values['bucket-size']) : null;
		return {
			action: 'template',
			docsRoot: parseDocsRoot(values['docs-root']),
			bucketSize,
			...(values.json && { json: true }),
		};
	}
	if (sub === 'check') {
		const values = flags(rest, CHECK_OPTIONS);
		if (values.config === undefined) {
			throw new UsageError('Provide --config PATH for lore policy check.');
		}
		return {
			action: 'check',
			policyPath: parseAbsoluteOption(values.config, '--config'),
			...(values.root !== undefined && { docsRoot: parseAbsoluteOption(values.root, '--root') }),
			...(values.json && { json: true }),
		};
	}
	throw new UsageError('Use lore policy template or lore policy check.');
}

function buildStarterPolicy(docsRoot: string, bucketSize: number | null) {
	return {
		docsRoot,
		allowedExtensions: ['.md'],
		excludedPaths: [] as string[],
		limits: {
			maxDocBytes: 131072,
			defaultListLimit: 10,
			maxListLimit: 100,
			defaultSearchLimit: 5,
			maxSearchLimit: 20,
			defaultMatchesPerFile: 2,
			maxMatchesPerFile: 5,
			maxLineSnippetChars: 120,
		},
		adr:
			bucketSize === null
				? { directory: 'decisions', digits: 4, bucketSize: null }
				: { directory: 'decisions', digits: 4, bucketSize, firstBucketStartsAtZero: true },
		categories: {
			architecture: 'System boundaries, components and data flow.',
			decisions: 'Architecture decision records and their rationale.',
			guides: 'Onboarding, setup and troubleshooting walkthroughs.',
			reference: 'Contracts, schemas and operational references.',
			root: 'Top-level documentation index.',
		},
		conventions: [
			'Use relative Markdown links inside the documentation root.',
			'Record significant architectural choices as numbered ADRs.',
		],
	};
}

function problemMessage(problem: BindingProblem): string {
	switch (problem) {
		case 'missing policy':
			return 'Policy file not found or unreadable. Check the --config path.';
		case 'oversized policy':
			return 'Policy file exceeds the 1 MiB size limit.';
		case 'invalid policy':
			return 'Policy file failed validation. Check JSON syntax, required fields and docsRoot confinement.';
		case 'conflicting root':
			return 'Documentation root does not match --root.';
		case 'unavailable root':
			return 'Documentation root directory is unavailable. Check docsRoot in the policy.';
	}
}

function runTemplate(command: Extract<PolicyCommand, { action: 'template' }>): Output {
	const policy = buildStarterPolicy(command.docsRoot, command.bucketSize);
	const stdout = command.json
		? formatJson({ suggestedFileName: 'lore.config.json', policy })
		: formatJson(policy);
	return { code: 0, stdout, stderr: '' };
}

function runCheck(command: Extract<PolicyCommand, { action: 'check' }>): Output {
	const checked = checkSession(
		{
			policyPath: command.policyPath,
			...(command.docsRoot !== undefined && { docsRoot: command.docsRoot }),
		},
		true,
	);
	if (checked.state !== 'verified') {
		return { code: 1, stdout: '', stderr: `${problemMessage(checked.state)}\n` };
	}
	try {
		const summary = createDocumentEngine(checked.session).describe();
		const payload = {
			valid: true as const,
			state: 'verified' as const,
			totalDocs: summary.totalDocs,
			categories: summary.categories,
			adr: summary.adr,
			conventionsCount: summary.conventions.length,
			allowedExtensions: summary.allowedExtensions,
			excludedPathsCount: summary.excludedPaths.length,
		};
		if (command.json) {
			return { code: 0, stdout: formatJson(payload), stderr: '' };
		}
		const categoryList = summary.categories.length
			? summary.categories.map((cat) => `${display(cat.name)} (${cat.docCount})`).join(', ')
			: 'none';
		const adrLayout =
			summary.adr.bucketSize === null ? 'flat' : `bucket size ${summary.adr.bucketSize}`;
		const lines = [
			'Policy: verified',
			`Documents: ${summary.totalDocs}`,
			`Categories: ${categoryList}`,
			`ADR directory: ${display(summary.adr.directory)} (${summary.adr.digits} digits, ${adrLayout})`,
			`Next ADR: ${summary.adr.next.nextNumber} (${display(summary.adr.next.suggestedPathPrefix)})`,
			`Conventions: ${summary.conventions.length}`,
			`Excluded paths: ${summary.excludedPaths.length}`,
		];
		return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
	} catch (error) {
		const message =
			error instanceof Error && error.message === 'Decision number space exhausted.'
				? 'Decision number space exhausted for this project.'
				: 'Cannot inspect documentation root. Check directory access and ADR numbering.';
		return { code: 1, stdout: '', stderr: `${message}\n` };
	}
}

/** Execute read-only policy scaffolding and offline policy verification. */
export function runPolicy(command: PolicyCommand): Output {
	return command.action === 'template' ? runTemplate(command) : runCheck(command);
}
