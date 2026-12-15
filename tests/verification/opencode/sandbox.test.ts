import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { probe, stagedProbe } from './sandbox.ts';

// Simulate OS responses without issuing any file, network or process probes.
const os = vi.hoisted(() => ({
	readFileSync: vi.fn(),
	openSync: vi.fn(),
	closeSync: vi.fn(),
	createConnection: vi.fn(),
	spawnSync: vi.fn(),
}));
vi.mock('node:fs', async (original) => ({ ...(await original()), ...os }));
vi.mock('node:net', () => ({ createConnection: os.createConnection }));
vi.mock('node:child_process', () => ({ spawnSync: os.spawnSync }));

function error(code: string) {
	return Object.assign(new Error('private'), { code });
}

function socket(code?: string) {
	const stream = Object.assign(new EventEmitter(), { destroy: vi.fn() });
	queueMicrotask(() => (code ? stream.emit('error', error(code)) : stream.emit('connect')));
	return stream;
}

beforeEach(() => {
	os.readFileSync.mockReset().mockReturnValue('inside');
	os.openSync.mockReset().mockImplementation((path: string) => {
		if (path === 'control') return 3;
		throw error('EPERM');
	});
	os.createConnection.mockReset().mockImplementation(() => socket('EACCES'));
	os.spawnSync.mockReset().mockReturnValue({ error: error('EPERM') });
});

it('requires a working control and explicit denials of every forbidden operation', async () => {
	const entered: string[] = [];
	expect(await probe(50123, (stage) => entered.push(stage))).toBe('pass');
	expect(entered).toEqual(['control-read', 'control-write', 'read', 'write', 'service', 'child']);
	expect(os.createConnection).toHaveBeenCalledWith({ host: '127.0.0.1', port: 50123 });
	expect(os.spawnSync).toHaveBeenCalledWith(
		process.execPath,
		['-e', 'process.exit(0)'],
		expect.objectContaining({ timeout: 1000 }),
	);
});

it('reports initialization failure outside the staged home before opening files', async () => {
	const progress = vi.fn();
	expect(await stagedProbe(progress)).toBe('init');
	expect(progress).toHaveBeenCalledExactlyOnceWith('init');
	expect(os.readFileSync).not.toHaveBeenCalled();
	expect(os.createConnection).not.toHaveBeenCalled();
});

it('distinguishes control reads and writes without disclosing thrown errors', async () => {
	os.readFileSync.mockReturnValueOnce('unexpected');
	expect(await probe(50123)).toBe('control-read');
	os.readFileSync.mockImplementationOnce(() => {
		throw error('EPERM');
	});
	expect(await probe(50123)).toBe('control-read');
	expect(os.openSync).not.toHaveBeenCalled();
	os.openSync.mockImplementationOnce(() => {
		throw error('EACCES');
	});
	expect(await probe(50123)).toBe('control-write');
	expect(os.createConnection).not.toHaveBeenCalled();
});

it('distinguishes missing settings and readable or writable settings from isolation', async () => {
	os.openSync.mockReturnValueOnce(3).mockImplementationOnce(() => {
		throw error('ENOENT');
	});
	expect(await probe(50123)).toBe('read');
	os.openSync.mockReturnValueOnce(3).mockReturnValueOnce(4);
	expect(await probe(50123)).toBe('read');
	os.openSync
		.mockReturnValueOnce(3)
		.mockImplementationOnce(() => {
			throw error('EACCES');
		})
		.mockReturnValueOnce(5);
	expect(await probe(50123)).toBe('write');
	expect(os.closeSync).toHaveBeenCalledWith(5);
	expect(os.createConnection).not.toHaveBeenCalled();
});

it('rejects a reachable service and a missing listener without attempting a child', async () => {
	os.createConnection.mockImplementationOnce(() => socket());
	expect(await probe(50123)).toBe('service');
	os.createConnection.mockImplementationOnce(() => socket('ECONNREFUSED'));
	expect(await probe(50123)).toBe('service');
	expect(os.spawnSync).not.toHaveBeenCalled();
});

it('identifies the current check when socket setup or process creation throws', async () => {
	const entered: string[] = [];
	os.createConnection.mockImplementationOnce(() => {
		entered.push('attempt');
		throw error('EINVAL');
	});
	expect(await probe(50123, (stage) => entered.push(stage))).toBe('service');
	expect(entered.slice(-2)).toEqual(['service', 'attempt']);
	expect(os.spawnSync).not.toHaveBeenCalled();
	os.spawnSync.mockImplementationOnce(() => {
		throw error('EINVAL');
	});
	expect(await probe(50123)).toBe('child');
});

it('rejects child execution, ambiguous launch failures and timeouts', async () => {
	for (const result of [
		{ status: 0 },
		{ status: 1 },
		{ error: error('ENOENT') },
		{ error: error('ETIMEDOUT') },
	]) {
		os.spawnSync.mockReturnValueOnce(result);
		expect(await probe(50123)).toBe('child');
	}
});
