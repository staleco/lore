import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { onTestFinished } from 'vitest';
import { createProjectSession } from '../../src/projects/projectSession.ts';
import { syntheticPolicy } from './syntheticPolicy.ts';

export { syntheticPolicy };

/** Dispose of only this test's synthetic checkout, including failed setups. */
export function syntheticProject(name: 'Atlas' | 'Meridian' = 'Atlas') {
	const base = realpathSync(mkdtempSync(join(tmpdir(), 'lore-project-')));
	onTestFinished(() => rmSync(base, { recursive: true, force: true }));
	const docsRoot = join(base, 'docs');
	const policyPath = join(base, 'settings', 'policy.json');
	mkdirSync(docsRoot);
	mkdirSync(dirname(policyPath));
	const policy = syntheticPolicy(name);
	writeFileSync(policyPath, JSON.stringify(policy));
	const session = createProjectSession({ policyPath, readOnly: name !== 'Atlas' });
	function seed(path: string, content: string) {
		const file = join(docsRoot, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, content);
		return file;
	}
	return { base, docsRoot, policyPath, policy, session, seed };
}
