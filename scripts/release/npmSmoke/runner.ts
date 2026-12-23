import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import root from '../../../package.json' with { type: 'json' };
import { readBytes } from '../../docs/snapshots/files.ts';
import { PackagingError } from '../npmPackage.ts';
import { smokePackages } from '../package-npm.ts';
import { checkCli, checkDenials, checkWorkspace, project } from './cli.ts';
import { check, isolated, run, type Sandbox, SmokeFailure } from './environment.ts';
import { install, preserve, rejectPlatforms, saveArtifact, uninstall } from './lifecycle.ts';
import { checkServer, checkStartup } from './mcp.ts';

type Log = (line: string) => void;
type Step = <T>(name: string, action: () => T) => T;

function platform(box: Sandbox, log: Log) {
	check(process.platform === 'darwin' && process.arch === 'x64', 'Requires Intel macOS.');
	const cpu = run(box, '/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string']).stdout.trim();
	check(cpu.startsWith('Intel'), 'Requires native Intel hardware.');
	check(process.geteuid?.() !== 0, 'Run as an unprivileged user.');
	const mac = run(box, '/usr/bin/sw_vers', ['-productVersion']).stdout.trim();
	const npm = run(box, 'npm', ['--version']).stdout.trim();
	check(/^\d+\.\d+(\.\d+)?$/.test(mac) && /^\d+\.\d+\.\d+$/.test(npm), 'Invalid versions.');
	log(`Intel macOS ${mac} (darwin-x64) · Node ${process.versions.node} · npm ${npm}`);
	log(`${root.name}@${root.version}`);
}

function seed(box: Sandbox) {
	const client = join(box.home, '.config', 'opencode');
	mkdirSync(client, { recursive: true, mode: 0o700 });
	writeFileSync(join(client, 'opencode.json'), '{"theme":"synthetic"}\n');
	const unrelated = join(box.bin, 'unrelated');
	writeFileSync(unrelated, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
	return {
		settings: preserve(client, unrelated, box.cwd),
		capture: () => preserve(box.home, box.projects, box.cwd, unrelated),
	};
}

function initialize(box: Sandbox) {
	const atlas = project(box, 'atlas', 'internal.md');
	const other = project(box, 'beacon', 'private.md');
	run(box, 'lore', ['skill', 'progress', 'record', 'testing', '--project', atlas.id]);
	const registry = join(box.env.XDG_CONFIG_HOME, 'lore');
	readBytes(join(registry, 'projects.json'), 8192);
	readBytes(join(registry, 'progress', 'atlas.json'), 8192);
	return { atlas, other };
}

function verifyProjects(box: Sandbox, step: Step, version: string, data: ReturnType<typeof seed>) {
	const { atlas, other } = step('Project initialization and registration', () => initialize(box));
	data.settings();
	const unchanged = data.capture();
	step('Workspace isolation and CLI probe', () => {
		checkWorkspace(box, atlas);
		checkWorkspace(box, other);
		checkDenials(box, atlas, other);
		unchanged();
	});
	step('MCP binding, reads and mutation denial', () => {
		checkStartup(box, atlas);
		checkServer(box, atlas, version);
		checkServer(box, other, version);
		unchanged();
	});
	return { atlas, unchanged };
}

function exercise(box: Sandbox, step: Step, log: Log, posthogProjectToken?: string) {
	step('Native environment', () => platform(box, log));
	const packages = step('Package inventory and integrity', () =>
		smokePackages(box.temp, posthogProjectToken),
	);
	const { candidate, upgrade } = packages;
	log(`Candidate: ${candidate.integrity}`);
	const data = seed(box);
	const initial = data.capture();
	step('Incompatible OS and CPU rejection', () => rejectPlatforms(box, packages));
	initial();
	const file = step('Isolated global installation', () => {
		const path = saveArtifact(box, 'candidate', candidate);
		install(box, path, candidate.version, posthogProjectToken);
		return path;
	});
	initial();
	step('CLI help, doctor and optional TUI', () => checkCli(box));
	initial();
	const { atlas, unchanged } = verifyProjects(box, step, candidate.version, data);
	function transition(path: string, version: string) {
		install(box, path, version, posthogProjectToken);
		checkServer(box, atlas, version);
	}
	step('Synthetic upgrade', () => {
		transition(saveArtifact(box, 'upgrade', upgrade), upgrade.version);
	});
	unchanged();
	step('Downgrade to original', () => transition(file, candidate.version));
	unchanged();
	step('Uninstallation', () => uninstall(box));
	step('Data preservation', unchanged);
	return candidate;
}

export function smokeNpm(log: Log, posthogProjectToken?: string) {
	let current = 'Disposable environment';
	function step<T>(name: string, action: () => T) {
		current = name;
		const result = action();
		log(`PASS  ${name}`);
		current = 'Data preservation';
		return result;
	}
	try {
		const candidate = isolated((box) => {
			const tested = exercise(box, step, log, posthogProjectToken);
			current = 'Temporary resource cleanup';
			return tested;
		});
		log('PASS  Temporary resource cleanup');
		return candidate;
	} catch (error) {
		const detail =
			error instanceof SmokeFailure || error instanceof PackagingError
				? error.message
				: 'Check the fixture and toolchain.';
		throw new SmokeFailure(`${current}: ${detail}`);
	}
}
