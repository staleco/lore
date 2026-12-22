/** Repository paths for the public collection. Its URL prefix stays /docs/. */
export const PUBLIC_DOCS_ROOT = 'packages/docs-public';
export const ALLOWED_DOC_CATEGORIES = ['guides', 'reference', 'architecture'] as const;
export const PUBLIC_DOC_PATTERNS = [
	'README.md',
	...ALLOWED_DOC_CATEGORIES.map((category) => `${category}/*.md`),
];
