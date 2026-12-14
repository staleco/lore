import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';

/** A developer home separate from every disposable project. No host settings are consulted. */
export function syntheticRegistry() {
	const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'lore-home-')));
	onTestFinished(() => rmSync(home, { recursive: true, force: true }));
	const config = join(home, '.config');
	const directory = join(config, 'lore');
	const file = join(directory, 'projects.json');
	const lock = join(directory, 'projects.lock');
	return { home, config, directory, file, lock };
}
