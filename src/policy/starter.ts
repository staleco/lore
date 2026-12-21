export const POLICY_FILENAME = 'lore.config.json';
export const DOCS_DIRNAME = 'docs';
export const DEFAULT_DOCS_ROOT = `./${DOCS_DIRNAME}`;

/** Project-neutral defaults shared by init and the read-only policy template. */
export function buildStarterPolicy(
	docsRoot: string = DEFAULT_DOCS_ROOT,
	bucketSize: number | null = null,
) {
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
