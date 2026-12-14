import assert from 'node:assert/strict';
import { join } from 'node:path';
import { changeAdapter, OPEN_CODE_SUPPORT } from '../../../src/clients/opencode/installation.ts';
import { adapterLayout } from '../../../src/clients/opencode/layout.ts';
import { inspectAdapter, type Installed } from '../../../src/clients/opencode/ownership.ts';
import { sameVersion } from '../../../src/filesystem/confinement.ts';
import { sameFile } from '../../../src/registry/location.ts';
import type { PrivateTree } from './environment.ts';

/** Bind to the generated home, never an argument, setting or observed launch path. */
export function candidate(tree: PrivateTree) {
	tree.check();
	assert.equal(OPEN_CODE_SUPPORT, 'preview');
	const directory = join(tree.root, 'home', '.config', 'lore');
	const layout = adapterLayout(directory);
	const extras = [layout.plugins, layout.receipt];
	let installed: Installed | undefined;

	function check() {
		tree.check(extras);
		const state = inspectAdapter(layout);
		assert(state.installed && state.created && installed);
		assert(sameFile(installed.parent, state.parent));
		assert(sameVersion(installed.file, state.file));
		assert(sameVersion(installed.receipt, state.receipt));
	}

	function publish() {
		tree.check();
		assert.equal(changeAdapter(directory, 'install', false), 'install');
		tree.check();
		assert.equal(changeAdapter(directory, 'install', true), 'added');
		const state = inspectAdapter(layout);
		assert(state.installed && state.created);
		installed = state;
		check();
		assert.equal(changeAdapter(directory, 'install', true), 'installed');
		check();
	}

	function restore() {
		if (!installed) return tree.check();
		check();
		assert.equal(changeAdapter(directory, 'restore', false), 'restore');
		check();
		assert.equal(changeAdapter(directory, 'restore', true), 'removed');
		tree.check();
		assert.equal(changeAdapter(directory, 'restore', true), 'absent');
		tree.check();
		installed = undefined;
	}

	return { publish, check, restore, plugin: layout.file, receipt: layout.receipt };
}
