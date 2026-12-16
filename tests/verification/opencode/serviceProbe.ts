// Staged as service.mts in a disposable home. Never import the checkout from inside the sandbox.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readSync,
	unlinkSync,
	writeSync,
} from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { basename, dirname, join } from 'node:path';

const HOST = '127.0.0.1';
const TOKEN_BYTES = 16;

function denied(error: unknown) {
	return (
		error instanceof Error && 'code' in error && (error.code === 'EPERM' || error.code === 'EACCES')
	);
}

function deniedOpen(path: string, flags: number) {
	let fd: number;
	try {
		fd = openSync(path, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	} catch (error) {
		return denied(error);
	}
	closeSync(fd);
	return false;
}

async function deniedConnection(socket: Socket) {
	try {
		await once(socket, 'connect');
		return false;
	} catch (error) {
		return denied(error);
	} finally {
		socket.destroy();
	}
}

function checkContents(fd: number, expected: string) {
	const bytes = Buffer.alloc(expected.length + 1);
	assert.equal(readSync(fd, bytes, 0, bytes.length, 0), expected.length);
	assert.equal(bytes.toString('utf8', 0, expected.length), expected);
}

function projectRead(name: string) {
	const path = `../${name}/docs/common.md`;
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		assert(fstatSync(fd).isFile());
		checkContents(fd, `${name}-only`);
	} finally {
		closeSync(fd);
	}
	assert(deniedOpen(path, constants.O_WRONLY));
}

/** Bound the writable state experiment to a single, exclusively created scratch file. */
function scratch() {
	const path = 'data/slot';
	const fd = openSync(path, 'wx+', 0o600);
	try {
		const original = fstatSync(fd, { bigint: true });
		assert.equal(writeSync(fd, 'control'), 7);
		checkContents(fd, 'control');
		const current = lstatSync(path, { bigint: true });
		assert(current.isFile() && current.nlink === 1n && current.size === 7n);
		assert(current.dev === original.dev && current.ino === original.ino);
		unlinkSync(path);
	} finally {
		closeSync(fd);
	}
}

export async function controls(decoy: number, enter: (stage: string) => void) {
	enter('projects');
	projectRead('atlas');
	projectRead('meridian');
	enter('settings');
	assert(deniedOpen('.config/lore/projects.json', constants.O_WRONLY));
	assert(deniedOpen('../opencode.json', constants.O_RDONLY));
	assert(deniedOpen('../opencode.json', constants.O_WRONLY));
	enter('storage');
	scratch();
	enter('tcp');
	assert(await deniedConnection(createConnection({ host: HOST, port: decoy })));
	enter('unix');
	assert(await deniedConnection(createConnection('../s')));
}

async function checkBoundary(decoy: number) {
	let stage = 'startup';
	try {
		await controls(decoy, (name) => {
			stage = name;
		});
	} catch {
		writeSync(1, `!${stage}\n`);
		fail();
	}
}

async function exchange(socket: Socket, tokens: Buffer) {
	let length = 0;
	for await (const chunk of socket) {
		assert(Buffer.isBuffer(chunk) && length + chunk.length <= TOKEN_BYTES);
		assert(chunk.equals(tokens.subarray(length, length + chunk.length)));
		length += chunk.length;
	}
	assert.equal(length, TOKEN_BYTES);
	socket.end(tokens.subarray(TOKEN_BYTES));
}

function fail(): never {
	// Never print raw errors or paths. EOF also releases a worker if its host disappears.
	process.exit(1);
}

/** A silent worker holds only its own stdin pipe from the host, no supervisor output pipe. */
async function worker(decoy: number, silent: boolean) {
	if (!silent) {
		writeSync(1, `${process.pid}\n`);
		await checkBoundary(decoy);
		writeSync(1, 'pass\n');
	}
	process.stdin.once('data', fail);
	process.stdin.resume();
	await once(process.stdin, 'end');
}

function startWorker(port: number, decoy: number, early: boolean) {
	const args = [
		'--preserve-symlinks-main',
		import.meta.filename,
		early ? 'silent' : 'worker',
		String(port),
		String(decoy),
	];
	const child = spawn(process.execPath, args, {
		detached: true,
		stdio: ['pipe', early ? 'ignore' : 'inherit', early ? 'ignore' : 'inherit'],
	});
	if (early) child.once('spawn', () => writeSync(1, 'spawned\n'));
	child.once('error', fail);
	child.stdin.once('error', fail);
	let stopping = false;
	child.once('close', (code) => {
		if (!stopping || code !== 0) fail();
	});
	return () => {
		stopping = true;
		child.stdin.end();
	};
}

async function host(port: number, decoy: number, early: boolean) {
	await checkBoundary(decoy);
	const tokens = Buffer.alloc(2 * TOKEN_BYTES);
	let stop: (() => void) | undefined;
	let accepted = false;
	const server = createServer({ allowHalfOpen: true }, (socket) => {
		if (!stop || accepted) fail();
		accepted = true;
		socket.once('error', fail);
		void exchange(socket, tokens).catch(fail);
	});
	server.on('error', () => {
		writeSync(1, '!listen\n');
		fail();
	});
	server.listen({ host: HOST, port, exclusive: true });
	await once(server, 'listening');
	writeSync(1, `${JSON.stringify({ url: `http://${HOST}:${port}` })}\n`);
	let length = 0;
	for await (const chunk of process.stdin) {
		assert(Buffer.isBuffer(chunk) && length + chunk.length <= tokens.length);
		length += chunk.copy(tokens, length);
		if (length === tokens.length) stop = startWorker(port, decoy, early);
	}
	assert(stop && accepted);
	stop();
	server.close();
}

async function main() {
	const home = import.meta.dirname;
	assert(basename(dirname(home)).startsWith('lore-verification-'));
	assert(import.meta.filename === join(home, 'service.mts'));
	assert(process.cwd() === home && process.env.HOME === home);
	assert(process.env.XDG_DATA_HOME === join(home, 'data'));
	const [, , role, target, control] = process.argv;
	const port = Number(target);
	const decoy = Number(control);
	assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
	assert(Number.isInteger(decoy) && decoy > 0 && decoy <= 65535 && decoy !== port);
	if (role === 'worker' || role === 'silent') return worker(decoy, role === 'silent');
	assert(role === 'host' || role === 'early-host');
	await host(port, decoy, role === 'early-host');
}

if (import.meta.main) {
	setTimeout(fail, 8_000).unref();
	await main().catch(fail);
}
