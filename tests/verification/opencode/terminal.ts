import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { PLUGIN_FILE, pluginBytes } from '../../../src/clients/opencode/artifact.ts';
import { installation } from '../../../src/diagnostics/installation.ts';
import type { PrivateTree } from './environment.ts';
import { terminalFixture } from './fixtures.ts';
import { main, runTrial } from './interactive.ts';

/** OpenCode discovers the loader above the workspace. Only Lore uses the disposable registry. */
function prepare(tree: PrivateTree) {
	const local = installation();
	assert(local.compatible && local.entrypoint);
	const { config, workspace } = terminalFixture(tree);
	const parent = tree.directory(tree.root, '.opencode');
	const plugins = tree.directory(parent, 'plugins');
	tree.file(plugins, PLUGIN_FILE, pluginBytes(config));
	tree.check();

	const target = `${basename(tree.root)}/${basename(workspace)}`;
	return [
		'Temporary read-only Lore plugin ready. OpenCode has not started.',
		'After separate authorization, run in a second terminal with the same temporary base:',
		`opencode --standalone "\${TMPDIR:-/tmp}/${target}"`,
		'Before cleanup, verify the private OpenCode server and its Lore child have exited.',
		'If unsure, press Ctrl+C to retain the trial for review.',
		'',
	].join('\n');
}

const trial = { flag: '--prepare-plugin', prepare };

export const terminal = runTrial.bind(undefined, trial);

if (import.meta.main) await main(trial);
