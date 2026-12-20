import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type DemoCaptureKind = 'vhs' | 'freeze';

export interface SiteDemoSpec {
	readonly id: string;
	readonly fileName: string;
	readonly kind: DemoCaptureKind;
	readonly title: string;
	readonly command: string;
	readonly alt: string;
	readonly caption: string;
}

export interface DiscoveredSiteDemo extends SiteDemoSpec {
	readonly publicPath: string;
	readonly available: boolean;
}

const DEFAULT_PUBLIC_DEMOS_DIR = resolve(import.meta.dirname, '../../public/demos');

export const SITE_DEMO_SPECS: readonly SiteDemoSpec[] = [
	{
		id: 'tui-browse',
		fileName: 'tui-browse.gif',
		kind: 'vhs',
		title: 'Charm TUI · Docs, ADR templates, audit & skills',
		command: 'lore tui --project atlas',
		alt: 'Animated terminal recording of the Lore Charm TUI browsing synthetic Atlas docs, previewing an ADR template, toggling overview audit findings, cycling skill templates, and switching themes.',
		caption:
			'Read-only Bubble Tea / Glamour browser with ADR template preview (2), overview diagnostics & audit findings (3), skill templates (4), search, and theme switching.',
	},
	{
		id: 'tui-onboard',
		fileName: 'tui-onboard.gif',
		kind: 'vhs',
		title: 'Charm TUI · Guided Huh onboarding wizard',
		command: 'lore tui onboard',
		alt: 'Animated terminal recording of the Lore Huh onboarding wizard prompting for a synthetic Atlas project ID, policy path, and checkout path before showing a preview.',
		caption:
			'Interactive Huh wizard with live path validation, command preview, and atomic CLI delegation.',
	},
	{
		id: 'cli-browse',
		fileName: 'cli-browse.gif',
		kind: 'vhs',
		title: 'TTY CLI · List, search, ADRs, audit & status',
		command: 'lore list --project atlas && lore docs check --project atlas',
		alt: 'Animated terminal recording of themed Lore CLI commands listing documents, searching for confinement, listing ADRs, auditing docs, and running lore status on synthetic Atlas.',
		caption: 'Zero-dependency Node 24 TTY styling honoring NO_COLOR and plain piped output.',
	},
	{
		id: 'cli-list',
		fileName: 'cli-list.svg',
		kind: 'freeze',
		title: 'Snapshot · lore list',
		command: 'lore list --project atlas',
		alt: 'Static Freeze terminal snapshot of lore list --project atlas output in the Illuminated Twilight palette.',
		caption: 'Bounded document listing with categories and frontmatter titles.',
	},
	{
		id: 'cli-search',
		fileName: 'cli-search.svg',
		kind: 'freeze',
		title: 'Snapshot · lore search',
		command: 'lore search "confinement" --project atlas',
		alt: 'Static Freeze terminal snapshot of lore search "confinement" --project atlas output in the Illuminated Twilight palette.',
		caption: 'Case-insensitive literal search with clamped line numbers and snippets.',
	},
	{
		id: 'cli-adr',
		fileName: 'cli-adr.svg',
		kind: 'freeze',
		title: 'Snapshot · lore adr list',
		command: 'lore adr list --project atlas',
		alt: 'Static Freeze terminal snapshot of lore adr list --project atlas output in the Illuminated Twilight palette.',
		caption: 'Policy-aware ADR listing without memorizing the configured decisions directory.',
	},
	{
		id: 'cli-audit',
		fileName: 'cli-audit.svg',
		kind: 'freeze',
		title: 'Snapshot · lore docs check',
		command: 'lore docs check --project atlas',
		alt: 'Static Freeze terminal snapshot of lore docs check --project atlas output in the Illuminated Twilight palette.',
		caption: 'Confined read-only audit verifying internal Markdown links, frontmatter, and ADRs.',
	},
];

function isRegularNonEmptyFile(filePath: string): boolean {
	try {
		const stats = lstatSync(filePath);
		return !stats.isSymbolicLink() && stats.isFile() && stats.size > 0;
	} catch {
		return false;
	}
}

/** Check which allowlisted synthetic VHS/Freeze captures exist as regular files under public/demos/. */
export function discoverSiteDemos(
	publicDemosDir: string = DEFAULT_PUBLIC_DEMOS_DIR,
): readonly DiscoveredSiteDemo[] {
	return SITE_DEMO_SPECS.map((spec) => ({
		...spec,
		publicPath: `/demos/${spec.fileName}`,
		available: isRegularNonEmptyFile(join(publicDemosDir, spec.fileName)),
	}));
}
