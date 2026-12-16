import assert from 'node:assert/strict';
import { join } from 'node:path';
import { resolveProject } from '../../../src/projects/resolveProject.ts';
import { SCHEMA_VERSION, type Registry } from '../../../src/registry/types.ts';
import { encodeRegistry } from '../../../src/registry/validation.ts';
import { syntheticPolicy } from '../../helpers/syntheticPolicy.ts';
import { environment, type PrivateTree } from './environment.ts';

function project(
	tree: PrivateTree,
	name: 'Atlas' | 'Meridian',
	readOnly: boolean,
	text = `# ${name}`,
) {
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
	const decision = tree.file(decisions, `${number}-example.md`, text);
	const sentinel = `${id}-only`;
	const common = tree.file(docsRoot, 'common.md', sentinel);
	const registration = { id, policyPath, docsRoot, readOnly };
	const documents = [docsRoot, decisions, decision, common] as const;
	return { checkout, workspace, registration, sentinel, category, documents };
}

export type Target = ReturnType<typeof project>;
type Link = Pick<Target, 'checkout' | 'workspace' | 'registration'>;

/** The adapter harness also needs a mapping with an offline policy. */
function registry(tree: PrivateTree, directory: string, targets: Link[], stale?: string) {
	const projects = targets.map((target) => target.registration);
	const repositories = targets.map(({ checkout, registration }) => ({
		path: checkout,
		projectId: registration.id,
	}));
	if (stale) {
		const id = 'offline';
		projects.push({
			id,
			policyPath: join(stale, 'missing.json'),
			docsRoot: join(stale, 'docs'),
			readOnly: true,
		});
		repositories.push({ path: stale, projectId: id });
	}
	const data: Registry = { schemaVersion: SCHEMA_VERSION, projects, repositories };
	tree.file(directory, 'projects.json', encodeRegistry(data, directory));
	for (const { workspace, registration } of targets) {
		const selected = resolveProject(directory, workspace);
		assert.equal(selected.project.id, registration.id);
		selected.verify();
	}
}

function workspaces(tree: PrivateTree, atlasReadOnly: boolean) {
	const env = environment(tree);
	const directory = tree.directory(env.XDG_CONFIG_HOME, 'lore');
	const atlas = project(tree, 'Atlas', atlasReadOnly);
	const meridian = project(tree, 'Meridian', true);
	const nested = tree.directory(atlas.workspace, 'nested');
	tree.directory(nested, '.git');
	const unrelated = tree.directory(tree.root, 'unlinked');
	return { env, directory, atlas, meridian, nested, unrelated };
}

/** No client configuration or writable registration in the manual CLI exercise. */
export function manualFixtures(tree: PrivateTree) {
	const { directory, atlas, meridian, unrelated } = workspaces(tree, true);
	tree.directory(unrelated, '.git');
	registry(tree, directory, [atlas, meridian]);
	tree.check();
}

/** Link only the empty workspace. Keep the policy and documents in the sibling Atlas tree. */
export function terminalFixture(tree: PrivateTree) {
	const { XDG_CONFIG_HOME: config } = environment(tree);
	const directory = tree.directory(config, 'lore');
	const text =
		'# Atlas architecture\n\nUse SQLite for offline search so the index works on a train.';
	const { registration } = project(tree, 'Atlas', true, text);
	const workspace = tree.directory(tree.root, 'workspace');
	registry(tree, directory, [{ checkout: workspace, workspace, registration }]);
	return { config, workspace };
}

export function fixtures(tree: PrivateTree, collision = false) {
	const { env, directory, atlas, meridian, nested, unrelated } = workspaces(tree, false);
	const client = tree.directory(env.XDG_CONFIG_HOME, 'opencode');
	const entry = { type: 'local', command: ['unrelated'], disabled: true };
	const servers = collision ? { lore: entry } : { unrelated: entry };
	const settings = tree.file(client, 'opencode.json', JSON.stringify({ mcp: { servers } }));
	const stale = tree.directory(tree.root, 'offline');
	registry(tree, directory, [atlas, meridian], stale);
	tree.check();
	return { tree, env, directory, settings, atlas, meridian, denied: [nested, unrelated, stale] };
}

export type Fixtures = ReturnType<typeof fixtures>;
