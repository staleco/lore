import { docPathToRoute, docPathToSlug } from './rewrite-doc-links.ts';

export const ALLOWED_DOC_CATEGORIES = [
	'guides',
	'reference',
	'architecture',
	'decisions',
	'engineering',
	'plans',
] as const;

export type DocCategory = (typeof ALLOWED_DOC_CATEGORIES)[number] | 'root';

export interface CategoryMeta {
	id: DocCategory;
	label: string;
	code: string;
	description: string;
	tone: 'cobalt' | 'iris' | 'rose' | 'emerald' | 'neutral';
}

export const CATEGORY_META: Record<DocCategory, CategoryMeta> = {
	root: {
		id: 'root',
		label: 'Overview',
		code: '00',
		description: 'Lore documentation index and repository maintenance guide.',
		tone: 'cobalt',
	},
	guides: {
		id: 'guides',
		label: 'Guides',
		code: '01',
		description: 'Setup, verification, browsing and troubleshooting walkthroughs.',
		tone: 'cobalt',
	},
	reference: {
		id: 'reference',
		label: 'Reference',
		code: '02',
		description:
			'Project policy, CLI, registry, MCP compatibility and client inspection contracts.',
		tone: 'iris',
	},
	architecture: {
		id: 'architecture',
		label: 'Architecture',
		code: '03',
		description: 'Module responsibilities, data flow and security boundaries.',
		tone: 'cobalt',
	},
	decisions: {
		id: 'decisions',
		label: 'Decisions (ADRs)',
		code: '04',
		description: 'Architecture decision records and their rationale.',
		tone: 'rose',
	},
	engineering: {
		id: 'engineering',
		label: 'Engineering',
		code: '05',
		description: 'Engineering standards, testing practices and performance baselines.',
		tone: 'emerald',
	},
	plans: {
		id: 'plans',
		label: 'Plans & Roadmap',
		code: '06',
		description: 'Roadmap, personal MVP criteria, proposals and verification plans.',
		tone: 'neutral',
	},
};

export interface DocFrontmatter {
	number?: string | undefined;
	title?: string | undefined;
	date?: string | undefined;
	status?: string | undefined;
}

export interface DocRecord {
	docPath: string;
	slug: string;
	route: string;
	category: DocCategory;
	title: string;
	summary: string;
	adrNumber?: string | undefined;
	status?: string | undefined;
	date?: string | undefined;
}

/** Extract the first `# Heading` from a Markdown body, stripping inline code/link markup. */
export function extractMarkdownTitle(body: string, fallback: string): string {
	const match = body.match(/^#\s+(.+?)\s*$/m);
	if (!match?.[1]) return fallback;
	return match[1]
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/`([^`]+)`/g, '$1')
		.replace(/[*_]/g, '')
		.trim();
}

/** Extract a short plain-text lead summary from the first non-heading, non-table paragraph. */
export function extractMarkdownSummary(body: string): string {
	const withoutHeading = body.replace(/^#\s+.+$/m, '').trim();
	const paragraphs = withoutHeading.split(/\n\s*\n/);
	for (const block of paragraphs) {
		const trimmed = block.trim();
		if (
			!trimmed ||
			trimmed.startsWith('#') ||
			trimmed.startsWith('|') ||
			trimmed.startsWith('```') ||
			trimmed.startsWith('>') ||
			trimmed.startsWith('- ') ||
			trimmed.startsWith('* ')
		) {
			continue;
		}
		const plain = trimmed
			.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
			.replace(/`([^`]+)`/g, '$1')
			.replace(/[*_]/g, '')
			.replace(/\s+/g, ' ')
			.trim();
		if (plain.length > 0) {
			return plain.length > 190 ? `${plain.slice(0, 187).trimEnd()}...` : plain;
		}
	}
	return '';
}

/** Determine the documentation category from a docs-relative file path. */
export function categoryFromDocPath(docPath: string): DocCategory {
	const firstSegment = docPath.split('/')[0] ?? '';
	if ((ALLOWED_DOC_CATEGORIES as readonly string[]).includes(firstSegment)) {
		return firstSegment as DocCategory;
	}
	return 'root';
}

/** Build a normalized DocRecord from raw file path, body, and optional YAML frontmatter. */
export function buildDocRecord(
	docPath: string,
	body: string,
	frontmatter: DocFrontmatter = {},
): DocRecord {
	const slug = docPathToSlug(docPath);
	const route = docPathToRoute(docPath);
	const category = categoryFromDocPath(docPath);
	const fallbackTitle = slug.split('/').pop() || 'Documentation';
	const rawTitle = frontmatter.title?.trim() || extractMarkdownTitle(body, fallbackTitle);
	const title = frontmatter.number ? `ADR ${frontmatter.number} — ${rawTitle}` : rawTitle;

	return {
		docPath,
		slug,
		route,
		category,
		title,
		summary: extractMarkdownSummary(body),
		adrNumber: frontmatter.number,
		status: frontmatter.status,
		date: frontmatter.date,
	};
}

/** Sort docs deterministically by category order, README index first, then path. */
export function sortDocRecords(records: readonly DocRecord[]): DocRecord[] {
	const order: readonly DocCategory[] = ['root', ...ALLOWED_DOC_CATEGORIES];
	return [...records].sort((a, b) => {
		const catDiff = order.indexOf(a.category) - order.indexOf(b.category);
		if (catDiff !== 0) return catDiff;
		const aIsReadme = a.docPath.endsWith('README.md') ? 0 : 1;
		const bIsReadme = b.docPath.endsWith('README.md') ? 0 : 1;
		if (aIsReadme !== bIsReadme) return aIsReadme - bIsReadme;
		return a.docPath.localeCompare(b.docPath);
	});
}

/** Map an ADR or doc status string to a Figma StatusBadge tone. */
export function statusToBadgeTone(
	status?: string,
): 'verified' | 'experimental' | 'cobalt' | 'iris' | 'rose' | 'neutral' {
	switch (status?.toLowerCase()) {
		case 'accepted':
			return 'verified';
		case 'proposed':
			return 'cobalt';
		case 'superseded':
		case 'deprecated':
			return 'rose';
		default:
			return 'neutral';
	}
}
