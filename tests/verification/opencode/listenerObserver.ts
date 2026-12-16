import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createConnection, type Socket } from 'node:net';
import { type Host, livePid, observerUid, ObserverClosureError, query } from './processObserver.ts';

const LOOPBACK = '127.0.0.1';
type Owner = { pid: number; uid: string; port: number };
export type ListenerEvidence = {
	ownership?: 'listener-failed' | 'connection-failed' | 'helper-unconfirmed' | 'pass';
};

export function listenerAvailable() {
	return observerUid('listener') !== undefined;
}

/** One NUL-terminated field set per line. Request neither paths nor command names. */
async function snapshot(owner: Owner, signal: AbortSignal) {
	const { pid, uid, port } = owner;
	assert(observerUid('listener') === uid);
	// -O disables lsof's own helper forks. The supervisor enforces the timeout.
	const args = [
		'-nP',
		'-l',
		'-O',
		'-a',
		'-p',
		String(pid),
		`-i4TCP@${LOOPBACK}:${port}`,
		'-F0puftPnT',
		'-Ts',
	];
	const output = await query('listener', args, signal);
	const records = output.toString('latin1').split('\0\n');
	assert(records.pop() === '' && records.shift() === `p${pid}\0u${uid}`);
	return records.map((record) => {
		const [fd, type, protocol, name, state, ...extra] = record.split('\0');
		assert(fd && /^f(?:0|[1-9]\d{0,3})$/.test(fd));
		assert(type === 'tIPv4' && protocol === 'PTCP' && extra.length === 0);
		return { fd, name, state };
	});
}

async function listener(owner: Owner, signal: AbortSignal) {
	const files = await snapshot(owner, signal);
	const file = files[0];
	assert(files.length === 1 && file?.state === 'TST=LISTEN');
	assert(file.name === `n${LOOPBACK}:${owner.port}`);
	return file;
}

function localPort(socket: Socket, port: number) {
	assert(socket.readyState === 'open' && !socket.destroyed);
	assert(socket.readableLength === 0 && socket.bytesRead === 0 && socket.bytesWritten === 0);
	assert(socket.remoteAddress === LOOPBACK && socket.remotePort === port);
	assert(socket.localAddress === LOOPBACK && socket.remoteFamily === 'IPv4');
	const local = socket.localPort;
	assert(local && Number.isInteger(local) && local > 0 && local <= 65535 && local !== port);
	return local;
}

/** Match both ends of this open connection. A listener snapshot alone can go stale. */
async function accepted(
	socket: Socket,
	owner: Owner,
	first: Awaited<ReturnType<typeof listener>>,
	signal: AbortSignal,
) {
	const interrupted = new AbortController();
	const stop = () => interrupted.abort();
	const run = AbortSignal.any([signal, interrupted.signal]);
	socket.once('error', stop);
	socket.once('close', stop);
	socket.once('readable', stop);
	try {
		await once(socket, 'connect', { signal: run });
		const local = localPort(socket, owner.port);
		const files = await snapshot(owner, run);
		run.throwIfAborted();
		assert(localPort(socket, owner.port) === local);
		assert(files.length === 2);
		const bound = files.find((file) => file.fd === first.fd);
		assert(bound && bound.name === first.name && bound.state === first.state);
		const peer = files.find((file) => file.fd !== first.fd);
		assert(peer?.state === 'TST=ESTABLISHED');
		assert(peer.name === `${first.name}->${LOOPBACK}:${local}`);
	} finally {
		socket.off('readable', stop);
	}
}

/** Return only the verified socket; never reconnect by URL after successful observation. */
export async function connectOwned(
	host: Host,
	port: number,
	signal: AbortSignal,
	steps: ListenerEvidence,
) {
	let socket: Socket | undefined;
	steps.ownership = 'listener-failed';
	try {
		assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
		const uid = observerUid('listener');
		assert(uid);
		const pid = livePid(host, signal);
		const owner = { pid, uid, port };
		const first = await listener(owner, signal);
		assert(livePid(host, signal) === pid);
		steps.ownership = 'connection-failed';
		socket = createConnection({ host: LOOPBACK, port, signal });
		await accepted(socket, owner, first, signal);
		assert(livePid(host, signal) === pid);
		steps.ownership = 'pass';
		return socket;
	} catch (error) {
		socket?.destroy();
		if (error instanceof ObserverClosureError) steps.ownership = 'helper-unconfirmed';
		throw error;
	}
}
