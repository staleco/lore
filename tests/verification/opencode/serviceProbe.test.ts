import { EventEmitter } from 'node:events';
import { constants } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { controls } from './serviceProbe.ts';

const os = vi.hoisted(() => ({
	openSync: vi.fn(),
	readSync: vi.fn(),
	closeSync: vi.fn(),
	fstatSync: vi.fn(),
	lstatSync: vi.fn(),
	writeSync: vi.fn(),
	unlinkSync: vi.fn(),
	createConnection: vi.fn(),
}));
vi.mock('node:fs', async (original) => ({ ...(await original()), ...os }));
vi.mock('node:net', () => ({ createConnection: os.createConnection }));
vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

function error(code: string) {
	return Object.assign(new Error('private'), { code });
}

function connection(code?: string) {
	const socket = Object.assign(new EventEmitter(), { destroy: vi.fn() });
	queueMicrotask(() => (code ? socket.emit('error', error(code)) : socket.emit('connect')));
	return socket;
}

function setup(allowed?: string) {
	const stages: string[] = [];
	const stat = { isFile: () => true, dev: 2n, ino: 3n, size: 7n, nlink: 1n };
	os.openSync.mockReset().mockImplementation((path: string, flags: number | string) => {
		if (path === 'data/slot' && flags === 'wx+') return 3;
		if (flags === (constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)) {
			if (path.startsWith('../atlas/')) return 4;
			if (path.startsWith('../meridian/')) return 5;
		}
		if (allowed === path) return 6;
		throw error('EACCES');
	});
	os.fstatSync.mockReturnValue(stat);
	os.lstatSync.mockReturnValue(stat);
	os.readSync.mockImplementation((fd: number, buffer: Buffer) =>
		buffer.write(fd === 3 ? 'control' : fd === 4 ? 'atlas-only' : 'meridian-only'),
	);
	os.writeSync.mockReturnValue(7);
	os.unlinkSync.mockClear();
	os.createConnection.mockReset().mockImplementation(() => connection('EPERM'));
	return { stages, run: () => controls(4096, (name) => stages.push(name)) };
}

it('requires positive reads and scratch I/O alongside file, TCP and Unix denials', async () => {
	const { run, stages } = setup();
	await run();
	expect(stages).toEqual(['projects', 'settings', 'storage', 'tcp', 'unix']);
	expect(os.unlinkSync).toHaveBeenCalledExactlyOnceWith('data/slot');
	expect(os.createConnection.mock.calls).toEqual([[{ host: '127.0.0.1', port: 4096 }], ['../s']]);
});

it.each(['../meridian/docs/common.md', '.config/lore/projects.json', '../opencode.json'])(
	'fails before opening a socket if access succeeds for %s',
	async (path) => {
		const { run } = setup(path);
		await expect(run()).rejects.toThrow();
		expect(os.createConnection).not.toHaveBeenCalled();
	},
);

it('leaves a replaced scratch file untouched', async () => {
	const { run, stages } = setup();
	os.lstatSync.mockReturnValueOnce({ isFile: () => true, dev: 2n, ino: 4n, size: 7n, nlink: 1n });
	await expect(run()).rejects.toThrow();
	expect(stages.at(-1)).toBe('storage');
	expect(os.unlinkSync).not.toHaveBeenCalled();
});

it.each(['connected', 'ENOENT', 'ECONNREFUSED'])(
	'rejects %s as Unix isolation evidence',
	async (code) => {
		const { run, stages } = setup();
		os.createConnection
			.mockImplementationOnce(() => connection('EACCES'))
			.mockImplementationOnce(() => connection(code === 'connected' ? undefined : code));
		await expect(run()).rejects.toThrow();
		expect(stages.at(-1)).toBe('unix');
	},
);
