import { lstatSync, type Stats } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { canonicalBinding } from '../registry/bindings.ts';
import { RegistryError } from '../registry/errors.ts';
import { separate } from '../registry/paths.ts';
import { readRegistry } from '../registry/storage.ts';
import type { Project } from '../registry/types.ts';
import { validId } from '../registry/validation.ts';
import {
	canonicalWorkspace,
	checkoutBoundary,
	MAX_COMPONENTS,
	selectWorkspace,
} from './workspace.ts';

const POLICY_FILENAME = 'lore.config.json';
const DOCS_DIRNAME = 'docs';
const MAX_SUGGESTED_ATTEMPTS = 99;

export type DiscoveryResult =
	| { readonly state: 'disabled'; readonly mode: 'explicit' }
	| { readonly state: 'linked'; readonly projectId: string; readonly workspace: string }
	| {
			readonly state: 'existing-project';
			readonly checkoutRoot: string;
			readonly projectId: string;
			readonly policyPath: string;
			readonly docsRoot: string;
	  }
	| {
			readonly state: 'registerable-policy';
			readonly checkoutRoot: string;
			readonly policyPath: string;
			readonly docsRoot: string;
			readonly suggestedId?: string;
	  }
	| { readonly state: 'invalid-policy'; readonly checkoutRoot: string }
	| {
			readonly state: 'docs-only';
			readonly checkoutRoot: string;
			readonly docsDir: string;
			readonly registeredProjectIds: readonly string[];
	  }
	| { readonly state: 'none'; readonly checkoutRoot: string };

function safeLstat(
	path: string,
): { readonly ok: true; readonly stats: Stats | undefined } | { readonly ok: false } {
	try {
		return { ok: true, stats: lstatSync(path, { throwIfNoEntry: false }) };
	} catch {
		return { ok: false };
	}
}

/** Stop at the nearest .git marker; if none exists above canonical, stay at canonical itself. */
function resolveCheckoutRoot(canonical: string): string {
	let steps = 0;
	for (let current = canonical; current !== dirname(current); current = dirname(current)) {
		if (steps === MAX_COMPONENTS) throw new RegistryError('workspace');
		steps += 1;
		if (checkoutBoundary(current)) return current;
	}
	return canonical;
}

function normalizeIdSeed(name: string): string {
	const cleaned = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64)
		.replace(/-+$/g, '');
	return validId(cleaned) ? cleaned : 'project';
}

function suggestProjectId(checkoutRoot: string, projects: readonly Project[]): string | undefined {
	const taken = new Set(projects.map((project) => project.id));
	const base = normalizeIdSeed(basename(checkoutRoot));
	if (!taken.has(base)) return base;
	const prefix = base.slice(0, 60).replace(/-+$/g, '') || 'project';
	for (let suffix = 2; suffix <= MAX_SUGGESTED_ATTEMPTS; suffix += 1) {
		const candidate = `${prefix}-${suffix}`;
		if (validId(candidate) && !taken.has(candidate)) return candidate;
	}
	return undefined;
}

function inspectPolicy(
	directory: string,
	checkoutRoot: string,
	projects: readonly Project[],
): DiscoveryResult | undefined {
	const policyPath = join(checkoutRoot, POLICY_FILENAME);
	const entry = safeLstat(policyPath);
	if (!entry.ok) return { state: 'invalid-policy', checkoutRoot };
	if (!entry.stats) return undefined;
	if (!entry.stats.isFile()) return { state: 'invalid-policy', checkoutRoot };
	let verified: { readonly policyPath: string; readonly docsRoot: string };
	try {
		verified = canonicalBinding(directory, { policyPath });
	} catch (error) {
		if (error instanceof RegistryError && error.problem === 'location') throw error;
		return { state: 'invalid-policy', checkoutRoot };
	}
	const existing = projects.find((project) => project.policyPath === verified.policyPath);
	if (existing) {
		return {
			state: 'existing-project',
			checkoutRoot,
			projectId: existing.id,
			policyPath: verified.policyPath,
			docsRoot: verified.docsRoot,
		};
	}
	const suggestedId = suggestProjectId(checkoutRoot, projects);
	return {
		state: 'registerable-policy',
		checkoutRoot,
		policyPath: verified.policyPath,
		docsRoot: verified.docsRoot,
		...(suggestedId !== undefined && { suggestedId }),
	};
}

function inspectDocsDir(
	directory: string,
	checkoutRoot: string,
	projects: readonly Project[],
): DiscoveryResult {
	const docsDir = join(checkoutRoot, DOCS_DIRNAME);
	const entry = safeLstat(docsDir);
	if (!entry.ok || !entry.stats?.isDirectory()) {
		return { state: 'none', checkoutRoot };
	}
	separate(directory, docsDir);
	return {
		state: 'docs-only',
		checkoutRoot,
		docsDir,
		registeredProjectIds: projects.map((project) => project.id),
	};
}

/**
 * Inspect an explicit workspace for assisted onboarding without mutating the registry or reading
 * Markdown documents. Disabled unless registry.discovery === 'assisted'.
 */
export function discoverWorkspace(directory: string, workspace: string): DiscoveryResult {
	const registry = readRegistry(directory);
	if (registry.discovery !== 'assisted') return { state: 'disabled', mode: 'explicit' };

	try {
		const selected = selectWorkspace(workspace, registry.repositories);
		return { state: 'linked', projectId: selected.id, workspace: selected.canonical };
	} catch (error) {
		if (!(error instanceof RegistryError) || error.problem !== 'unlinked') throw error;
	}

	const canonical = canonicalWorkspace(workspace);
	const checkoutRoot = resolveCheckoutRoot(canonical);
	separate(directory, checkoutRoot);

	return (
		inspectPolicy(directory, checkoutRoot, registry.projects) ??
		inspectDocsDir(directory, checkoutRoot, registry.projects)
	);
}
