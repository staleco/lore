import { chmodSync, lstatSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { DOCS_DIRNAME, POLICY_FILENAME } from '../../../src/policy/starter.ts';
import { readBytes } from '../../docs/snapshots/files.ts';
import { check, run, type Sandbox } from './environment.ts';
import { preserve } from './lifecycle.ts';

export function checkCli(box: Sandbox) {
	const help = run(box, 'lore', ['--help']);
	check(help.stdout.includes('lore init') && !help.stdout.includes('lore tui'), 'Invalid help.');
	const doctor: unknown = JSON.parse(run(box, 'lore', ['doctor', '--json']).stdout);
	check(
		isRecord(doctor) &&
			doctor.ok === true &&
			isRecord(doctor.installation) &&
			doctor.installation.compatible === true &&
			doctor.installation.entrypoint === true,
		'Missing packaged runtime.',
	);
	const tui = run(box, 'lore', ['tui', 'onboard'], { expected: 1 });
	check(!tui.stdout && tui.stderr.includes('npm package'), 'Unexpected TUI behavior.');
}

export function project(box: Sandbox, id: string, excluded: string) {
	const cwd = join(box.projects, `${id} workspace`);
	const policy = join(cwd, POLICY_FILENAME);
	const docs = join(cwd, DOCS_DIRNAME);
	const content = `# ${id} guide`;
	mkdirSync(cwd);
	run(box, 'lore', ['init'], { cwd });
	const starter: unknown = JSON.parse(readBytes(policy, 8192).toString('utf8'));
	check(isRecord(starter) && Array.isArray(starter.excludedPaths), 'Invalid starter policy.');
	run(box, 'lore', ['policy', 'check', '--config', policy]);
	writeFileSync(policy, JSON.stringify({ ...starter, excludedPaths: [excluded] }));
	writeFileSync(join(docs, 'guide.md'), content, { flag: 'wx' });
	writeFileSync(join(docs, excluded), 'Excluded document', { flag: 'wx' });
	const unchanged = preserve(cwd, box.home);
	run(box, 'lore', ['init'], { cwd });
	unchanged();
	run(box, 'lore', ['project', 'add', id, '--config', policy, '--repo', cwd]);
	return { id, cwd, policy, docs, content, excluded };
}

export type Project = ReturnType<typeof project>;

function denied(box: Sandbox, args: string[]) {
	const { stdout, stderr } = run(box, 'lore', args, { expected: 1 });
	check(!stdout && stderr && !stderr.includes(box.root), 'Unexpected CLI denial output.');
}

export function checkWorkspace(box: Sandbox, target: Project) {
	const selector = ['--workspace', target.cwd];
	const list = run(box, 'lore', ['list', ...selector]);
	check(list.stdout.trim() === 'guide.md', 'Unexpected workspace listing.');
	const read = run(box, 'lore', ['read', 'guide.md', ...selector]);
	check(read.stdout.trim() === target.content, 'Incorrect workspace document.');
	denied(box, ['read', target.excluded, ...selector]);
	const report: unknown = JSON.parse(run(box, 'lore', ['status', ...selector, '--json']).stdout);
	check(
		isRecord(report) &&
			report.ok === true &&
			isRecord(report.registry) &&
			report.registry.id === target.id &&
			report.registry.mode === 'read-only',
		'Unexpected registry binding.',
	);
	check(
		report.agreement === 'matching' &&
			isRecord(report.probe) &&
			report.probe.state === 'available' &&
			report.probe.mode === 'read-only',
		'Packaged MCP probe failed.',
	);
}

export function checkDenials(box: Sandbox, atlas: Project, other: Project) {
	denied(box, ['list', '--workspace', box.cwd]);
	const selector = ['--workspace', atlas.cwd];
	const alias = join(atlas.docs, 'alias.md');
	symlinkSync(join(other.docs, 'guide.md'), alias);
	try {
		denied(box, ['read', 'alias.md', ...selector]);
	} finally {
		unlinkSync(alias);
	}
	const file = join(atlas.docs, 'guide.md');
	const permissions = lstatSync(file).mode & 0o777;
	chmodSync(file, 0);
	try {
		denied(box, ['read', 'guide.md', ...selector]);
	} finally {
		chmodSync(file, permissions);
	}
}
