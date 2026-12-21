import type { NavGroup } from '../components/NavigationMenu.astro';
import { ALLOWED_DOC_CATEGORIES, CATEGORY_META, type DocCategory, type DocRecord } from './docs.ts';

/** Flagship Figma sidebar menu used on Getting Started, CLI, MCP, and Clients pages. */
export function buildFlagshipNav(currentPath: string): NavGroup[] {
	return [
		{
			heading: 'Guide',
			items: [
				{ label: 'Overview', href: '/', active: currentPath === '/' },
				{
					label: 'Getting started',
					href: '/getting-started/',
					active: currentPath === '/getting-started/',
				},
				{ label: 'Manage projects', href: '/docs/guides/manage-projects/' },
				{ label: 'Registry design', href: '/docs/guides/registry-design/' },
			],
		},
		{
			heading: 'Reference',
			items: [
				{ label: 'CLI commands', href: '/cli/', active: currentPath === '/cli/' },
				{ label: 'lore.config.json', href: '/docs/reference/lore-config/' },
				{ label: 'MCP contract', href: '/mcp/', active: currentPath === '/mcp/' },
				{ label: 'Client compatibility', href: '/clients/', active: currentPath === '/clients/' },
				{ label: 'All Markdown docs', href: '/docs/', active: currentPath === '/docs/' },
			],
		},
	];
}

/** Build the grouped sidebar navigation for rendered Markdown docs under /docs/. */
export function buildDocsNav(
	records: readonly DocRecord[],
	currentRoute: string,
	activeCategory?: DocCategory,
): NavGroup[] {
	const groups: NavGroup[] = [
		{
			heading: 'Library',
			items: [
				{ label: 'Documentation index', href: '/docs/', active: currentRoute === '/docs/' },
				{ label: 'Quick start guide', href: '/getting-started/' },
				{ label: 'CLI & Registry', href: '/cli/' },
				{ label: 'MCP Contract', href: '/mcp/' },
				{ label: 'Client Compatibility', href: '/clients/' },
			],
		},
	];

	for (const cat of ALLOWED_DOC_CATEGORIES) {
		const meta = CATEGORY_META[cat];
		const catRecords = records.filter((r) => r.category === cat);
		if (catRecords.length === 0) continue;

		// On a specific doc page, show all docs in the active category and link to other categories cleanly.
		if (activeCategory && activeCategory !== 'root' && cat !== activeCategory) {
			const first = catRecords[0];
			if (first) {
				groups.push({
					heading: `${meta.code} · ${meta.label}`,
					items: [{ label: `${meta.label} (${catRecords.length})`, href: first.route }],
				});
			}
			continue;
		}

		groups.push({
			heading: `${meta.code} · ${meta.label}`,
			items: catRecords.map((doc) => ({
				label: doc.adrNumber
					? `${doc.adrNumber} · ${doc.title.replace(/^ADR \d+\s+—\s+/, '')}`
					: doc.title,
				href: doc.route,
				active: doc.route === currentRoute,
			})),
		});
	}

	return groups;
}
