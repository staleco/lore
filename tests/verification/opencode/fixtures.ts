import assert from 'node:assert/strict';
import { join } from 'node:path';
import { resolveProject } from '../../../src/projects/resolveProject.ts';
import { SCHEMA_VERSION, type Registry } from '../../../src/registry/types.ts';
import { encodeRegistry } from '../../../src/registry/validation.ts';
import { syntheticPolicy } from '../../helpers/syntheticPolicy.ts';
import { environment, type PrivateTree } from './environment.ts';

function project(tree: PrivateTree, name: 'Atlas' | 'Meridian') {
	const id = name.toLowerCase();
	const policy = syntheticPolicy(name);
	const checkout = tree.directory(tree.root, id);
	tree.directory(checkout, '.git');
	const workspace = tree.directory(checkout, 'src');
	const docsRoot = tree.directory(checkout, 'docs');
	const settings = tree.directory(checkout, 'settings');
	const policyPath = tree.file(settings, 'policy.json', JSON.stringify(policy));
	const category = policy.adr.directory;
	const decisions = tree.directory(docsRoot, category);
	const number = '1'.padStart(policy.adr.digits, '0');
	const decision = tree.file(decisions, `${number}-example.md`, `# ${name}`);
	const sentinel = `${id}-only`;
	const common = tree.file(docsRoot, 'common.md', sentinel);
	const registration = { id, policyPath, docsRoot, readOnly: name !== 'Atlas' };
	const documents = [docsRoot, decisions, decision, common] as const;
	return { checkout, workspace, registration, sentinel, category, documents };
}

export type Target = ReturnType<typeof project>;

/** Encode a valid graph with one offline policy, without following any workstation reference. */
function registry(tree: PrivateTree, directory: string, targets: Target[], stale: string) {
	const missing = {
		id: 'offline',
		policyPath: join(stale, 'missing.json'),
		docsRoot: join(stale, 'docs'),
		readOnly: true,
	};
	const projects = [...targets.map((target) => target.registration), missing];
	const repositories = targets.map(({ checkout, registration }) => ({
		path: checkout,
		projectId: registration.id,
	}));
	repositories.push({ path: stale, projectId: missing.id });
	const data: Registry = { schemaVersion: SCHEMA_VERSION, projects, repositories };
	tree.file(directory, 'projects.json', encodeRegistry(data, directory));
	for (const { workspace, registration } of targets) {
		const selected = resolveProject(directory, workspace);
		assert.equal(selected.project.id, registration.id);
		selected.verify();
	}
}

export function fixtures(tree: PrivateTree, collision = false) {
	const env = environment(tree);
	const directory = tree.directory(env.XDG_CONFIG_HOME, 'lore');
	const client = tree.directory(env.XDG_CONFIG_HOME, 'opencode');
	const entry = { type: 'local', command: ['unrelated'], disabled: true };
	const servers = collision ? { lore: entry } : { unrelated: entry };
	const settings = tree.file(client, 'opencode.json', JSON.stringify({ mcp: { servers } }));
	const atlas = project(tree, 'Atlas');
	const meridian = project(tree, 'Meridian');
	const nested = tree.directory(atlas.workspace, 'nested');
	tree.directory(nested, '.git');
	const unrelated = tree.directory(tree.root, 'unlinked');
	const stale = tree.directory(tree.root, 'offline');
	registry(tree, directory, [atlas, meridian], stale);
	tree.check();
	return { tree, env, directory, settings, atlas, meridian, denied: [nested, unrelated, stale] };
}

export type Fixtures = ReturnType<typeof fixtures>;
