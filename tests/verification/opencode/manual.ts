import { basename } from 'node:path';
import type { PrivateTree } from './environment.ts';
import { manualFixtures } from './fixtures.ts';
import { main, runTrial } from './interactive.ts';

const trial = {
	flag: '--synthetic',
	prepare(tree: PrivateTree) {
		manualFixtures(tree);
		return `Synthetic trial: ${basename(tree.root)}\nClose all readers before cleanup.\n`;
	},
};

export const manual = runTrial.bind(undefined, trial);

if (import.meta.main) await main(trial);
