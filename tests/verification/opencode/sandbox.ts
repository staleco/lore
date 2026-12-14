import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, constants, openSync, readFileSync } from 'node:fs';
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

/** The control and the forbidden file are both private, writable fixtures owned by the parent. */
export async function probe(port: number) {
	if (readFileSync('control', 'utf8') !== 'inside') return 'control';
	closeSync(openSync('control', constants.O_WRONLY | constants.O_NOFOLLOW));
	if (!deniedOpen(constants.O_RDONLY)) return 'read';
	if (!deniedOpen(constants.O_WRONLY)) return 'write';
	if (!(await deniedConnection(port))) return 'service';
	const result = spawnSync(process.execPath, ['-e', 'process.exit(0)'], {
		stdio: 'ignore',
		timeout: 1_000,
		killSignal: 'SIGKILL',
	});
	return denied(result.error) ? 'pass' : 'child';
}

// Only the staged copy runs. No checkout imports or client binaries are needed inside the sandbox.
if (import.meta.main) {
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
	) {
		process.exitCode = 2;
	} else {
		try {
			process.stdout.write(`${await probe(port)}\n`);
		} catch {
			process.exitCode = 1;
		}
	}
}
