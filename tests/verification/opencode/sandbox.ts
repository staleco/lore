import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, constants, openSync, readFileSync, writeSync } from 'node:fs';
import { createConnection } from 'node:net';
import { basename, dirname } from 'node:path';

/** Only an explicit OS denial counts. A missing file, closed port or timeout proves nothing. */
function denied(error: unknown) {
	return (
		error instanceof Error && 'code' in error && (error.code === 'EACCES' || error.code === 'EPERM')
	);
}

function deniedOpen(flags: number) {
	let fd: number;
	try {
		fd = openSync('../opencode.json', flags | constants.O_NOFOLLOW);
	} catch (error) {
		return denied(error);
	}
	closeSync(fd);
	return false;
}

async function deniedConnection(port: number) {
	const socket = createConnection({ host: '127.0.0.1', port });
	try {
		await once(socket, 'connect');
		return false;
	} catch (error) {
		return denied(error);
	} finally {
		socket.destroy();
	}
}

/** One digit per entered check, in this order. The final verdict is a separate token. */
export const STAGES = [
	'init',
	'control-read',
	'control-write',
	'read',
	'write',
	'service',
	'child',
] as const;
type Stage = (typeof STAGES)[number];
type Progress = (stage: Stage) => void;

function deniedChild() {
	const result = spawnSync(process.execPath, ['-e', 'process.exit(0)'], {
		stdio: 'ignore',
		timeout: 1_000,
		killSignal: 'SIGKILL',
	});
	return denied(result.error);
}

/** The control and the forbidden file are both private, writable fixtures owned by the parent. */
export async function probe(port: number, progress?: Progress) {
	const checks = {
		'control-read': () => readFileSync('control', 'utf8') === 'inside',
		'control-write': () => {
			closeSync(openSync('control', constants.O_WRONLY | constants.O_NOFOLLOW));
			return true;
		},
		read: () => deniedOpen(constants.O_RDONLY),
		write: () => deniedOpen(constants.O_WRONLY),
		service: () => deniedConnection(port),
		child: deniedChild,
	};
	for (const stage of STAGES) {
		if (stage === 'init') continue;
		progress?.(stage);
		try {
			if (!(await checks[stage]())) return stage;
		} catch {
			return stage;
		}
	}
	return 'pass';
}

// Only the staged copy runs. No checkout imports or client binaries are needed inside the sandbox.
export async function stagedProbe(progress?: Progress) {
	progress?.('init');
	try {
		const port = Number(process.argv[2]);
		const home = import.meta.dirname;
		if (
			basename(import.meta.filename) !== 'probe.mts' ||
			!basename(dirname(home)).startsWith('lore-verification-') ||
			process.cwd() !== home ||
			process.env.HOME !== home ||
			!Number.isInteger(port) ||
			port < 1 ||
			port > 65535
		)
			return 'init';
		return probe(port, progress);
	} catch {
		return 'init';
	}
}

if (import.meta.main) {
	// Flush each marker before the operation: the parent kills the probe on the first stderr byte.
	const result = await stagedProbe((stage) => writeSync(1, String(STAGES.indexOf(stage) + 1)));
	if (result === 'init') process.exitCode = 2;
	process.stdout.write(result === 'pass' ? 'pass\n' : 'fail\n');
}
