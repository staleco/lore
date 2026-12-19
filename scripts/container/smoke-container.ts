import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface DockerResult {
	readonly status: number;
	readonly stdout: string;
	readonly stderr: string;
}

export type DockerRunner = (args: readonly string[]) => DockerResult;

export interface SmokeOptions {
	readonly image: string;
	readonly expectedVersion: string;
	readonly runDocker?: DockerRunner;
}

function defaultRunDocker(args: readonly string[]): DockerResult {
	const result = spawnSync('docker', args, { encoding: 'utf8' });
	if (result.error) throw result.error;
	return {
		status: result.status ?? 1,
		stdout: result.stdout ?? '',
		stderr: result.stderr ?? '',
	};
}

function assertStatus(label: string, result: DockerResult, expected: number): void {
	if (result.status === expected) return;
	throw new Error(
		`${label}: expected exit ${expected}, got ${result.status}${result.stderr ? ` (${result.stderr.trim()})` : ''}`,
	);
}

/** Verify runtime CLI version, doctor health, fail-closed MCP startup and image cleanliness. */
export function smokeContainer(options: SmokeOptions): void {
	const { image, expectedVersion, runDocker = defaultRunDocker } = options;

	const version = runDocker(['run', '--rm', '--read-only', image, 'version']);
	assertStatus('version check', version, 0);
	const expectedLine = `lore ${expectedVersion}`;
	if (version.stdout.trim() !== expectedLine) {
		throw new Error(`version check: expected "${expectedLine}", got "${version.stdout.trim()}"`);
	}

	const doctor = runDocker(['run', '--rm', '--read-only', image, 'doctor']);
	assertStatus('doctor check', doctor, 0);
	for (const marker of ['PASS  Node.js runtime', 'PASS  Local MCP entrypoint']) {
		if (!doctor.stdout.includes(marker)) {
			throw new Error(`doctor check: missing "${marker}" in output`);
		}
	}

	const mcp = runDocker([
		'run',
		'--rm',
		'--read-only',
		'--entrypoint',
		'node',
		image,
		'/app/src/mcp/server.ts',
	]);
	assertStatus('fail-closed MCP check', mcp, 1);
	if (mcp.stdout.length > 0) {
		throw new Error('fail-closed MCP check: expected empty stdout');
	}

	const stray = runDocker([
		'run',
		'--rm',
		'--read-only',
		'--entrypoint',
		'sh',
		image,
		'-c',
		'find /app -name "*.test.ts" -o -name "lore.config.json"',
	]);
	assertStatus('image contents check', stray, 0);
	if (stray.stdout.trim().length > 0) {
		throw new Error(`image contents check: unexpected files found:\n${stray.stdout.trim()}`);
	}
}

function readPackageVersion(): string {
	const manifestPath = resolve(import.meta.dirname, '../../package.json');
	const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: unknown };
	if (typeof parsed.version !== 'string' || parsed.version.length === 0) {
		throw new Error('Could not read package.json version.');
	}
	return parsed.version;
}

function parseArgs(argv: readonly string[]): { readonly image: string; readonly version: string } {
	let image = '';
	let version = '';
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === '--version') {
			version = argv[++index] ?? '';
			if (!version) throw new Error('Missing value for --version.');
		} else if (arg && !arg.startsWith('-') && !image) {
			image = arg;
		} else {
			throw new Error(
				'Usage: node scripts/container/smoke-container.ts <image> [--version <semver>]',
			);
		}
	}
	if (!image) {
		throw new Error(
			'Usage: node scripts/container/smoke-container.ts <image> [--version <semver>]',
		);
	}
	return { image, version: version || readPackageVersion() };
}

function main(): void {
	let args: { readonly image: string; readonly version: string };
	try {
		args = parseArgs(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 2;
		return;
	}
	try {
		smokeContainer({ image: args.image, expectedVersion: args.version });
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 1;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	main();
}
