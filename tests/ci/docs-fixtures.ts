import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSnapshot } from '../../scripts/docs/snapshots/create.ts';

interface Fixture {
	version: string;
	base?: string;
	commit?: string;
	text?: string;
}

export function buildSnapshot(root: string, fixture: Fixture) {
	const { version, base = '/lore', commit = 'a'.repeat(40), text = version } = fixture;
	const dir = mkdtempSync(join(root, 'build-'));
	const dist = join(dir, 'dist');
	const mount = `${base === '/' ? '' : base}/${version}`;
	for (const route of ['', 'cli', 'getting-started', 'clients', 'mcp', 'docs', 'docs/guide']) {
		mkdirSync(join(dist, route), { recursive: true });
		writeFileSync(
			join(dist, route, 'index.html'),
			`<h1 id="intro">${text}</h1><a href="${mount}/cli/">CLI</a><script src="${mount}/site.js"></script>`,
		);
	}
	writeFileSync(join(dist, 'site.js'), `// ${text}`);
	const directory = join(dir, 'snapshot');
	const snapshot = createSnapshot({ version, base, commit, dist, output: directory });
	return { directory, snapshot, dist };
}
