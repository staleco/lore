import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempDisposableSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const MAX_OUTPUT = 256 * 1024;
const TIMEOUT_MS = 15_000;

/** Only fixed, non-sensitive diagnostics may be reported outside the disposable tree. */
export class SmokeFailure extends Error {}

export function check(condition: unknown, message: string): asserts condition {
	if (!condition) throw new SmokeFailure(message);
}

function environment(root: string) {
	const home = join(root, 'home');
	const prefix = join(root, 'npm prefix');
	const bin = join(prefix, 'bin');
	const cwd = join(root, 'outside checkout');
	const tools = join(root, 'runtime');
	const projects = join(root, 'projects');
	const temp = join(root, 'temporary');
	for (const dir of [home, bin, cwd, tools, projects, temp]) {
		mkdirSync(dir, { recursive: true, mode: 0o700 });
	}
	symlinkSync(process.execPath, join(tools, 'node'));
	const env = {
		HOME: home,
		XDG_CONFIG_HOME: join(home, '.config'),
		TMPDIR: temp,
		PATH: [tools, bin].join(delimiter),
		POSTHOG_TELEMETRY: '0',
	};
	const npmEnv = {
		...env,
		PATH: process.env.PATH,
		npm_config_cache: join(root, 'cache'),
		npm_config_prefix: prefix,
		npm_config_globalconfig: join(root, 'global.npmrc'),
		npm_config_userconfig: join(root, 'user.npmrc'),
		npm_config_offline: 'true',
		npm_config_ignore_scripts: 'true',
		npm_config_update_notifier: 'false',
	};
	return { root, home, prefix, bin, cwd, projects, temp, env, npmEnv };
}

export type Sandbox = ReturnType<typeof environment>;

function cleanup(work: { remove(): void }) {
	try {
		work.remove();
	} catch {
		throw new SmokeFailure('Temporary resource cleanup failed.');
	}
}

export function isolated<T>(run: (box: Sandbox) => T): T {
	const work = mkdtempDisposableSync(join(realpathSync(tmpdir()), 'lore-npm-smoke-'));
	try {
		return run(environment(work.path));
	} finally {
		cleanup(work);
	}
}

interface Options {
	readonly cwd?: string;
	readonly input?: string;
	readonly expected?: number;
	readonly timeout?: number;
}

/** Resolve Lore only through npm's links, and never pass through user or client settings. */
export function run(
	box: Sandbox,
	command: 'lore' | 'lore-mcp' | 'npm' | '/usr/bin/sw_vers' | '/usr/sbin/sysctl',
	args: string[],
	options: Options = {},
) {
	const result = spawnSync(command, args, {
		cwd: options.cwd ?? box.cwd,
		env: command === 'npm' ? box.npmEnv : box.env,
		encoding: 'utf8',
		input: options.input ?? '',
		timeout: options.timeout ?? TIMEOUT_MS,
		killSignal: 'SIGKILL',
		maxBuffer: MAX_OUTPUT,
	});
	check(!result.error && !result.signal, `${command} could not start or exceeded process limits.`);
	check(result.status === (options.expected ?? 0), `${command} returned exit ${result.status}.`);
	return { stdout: result.stdout, stderr: result.stderr };
}
