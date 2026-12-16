import { existsSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { FLAGS, HOST_PID, LOCAL_PORT, os, setup } from './boundaryHost.ts';
import { helper } from './observerHost.ts';

const FLAGS_OWNED = ['--native-boundary', '--listener-ownership-experiment'];
const OWNER = `p${HOST_PID}\0u501\0\n`;
const FILE = 'tIPv4\0PTCP\0n127.0.0.1:';

function records() {
	const port = Number(os.spawn.mock.calls[0]?.[1].at(-2));
	const bound = `f12\0${FILE}${port}\0TST=LISTEN\0\n`;
	const accepted = `f13\0${FILE}${port}->127.0.0.1:${LOCAL_PORT}\0TST=ESTABLISHED\0\n`;
	return { port, bound, accepted };
}

function connection() {
	const result = os.createConnection.mock.results[0];
	if (result?.type !== 'return') throw new Error('Missing synthetic connection.');
	return result.value;
}

function reply(make: (rows: ReturnType<typeof records>) => string) {
	os.lsof.mockImplementationOnce(() => {
		const child = helper();
		queueMicrotask(() => child.complete(make(records())));
		return child;
	});
}

function firstSnapshot() {
	reply(({ bound }) => OWNER + bound);
}

async function holdSecondQuery(fakeTime = false) {
	const { run, root, cancel } = setup();
	const observing = Promise.withResolvers<void>();
	const child = helper();
	firstSnapshot();
	os.lsof.mockImplementationOnce(() => {
		if (fakeTime) vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		observing.resolve();
		return child;
	});
	if (fakeTime) {
		onTestFinished(() => {
			vi.useRealTimers();
		});
	}
	const pending = run(FLAGS_OWNED);
	await observing.promise;
	return { child, pending, root, cancel };
}

it('requires a separate exact opt-in and an eligible observer before setup', async () => {
	const { run } = setup();
	expect((await run([...FLAGS, '--listener-ownership-experiment'])).outcome).toBe('refused');
	expect((await run([...FLAGS_OWNED, '--port', '51000'])).outcome).toBe('refused');
	os.uid.mockReturnValueOnce(undefined);
	expect((await run(FLAGS_OWNED)).outcome).toBe('refused');
	expect(os.createServer).not.toHaveBeenCalled();
	expect(os.spawn).not.toHaveBeenCalled();
});

function expectScopedQueries(port: number) {
	const args = [
		'-nP',
		'-l',
		'-O',
		'-a',
		'-p',
		String(HOST_PID),
		`-i4TCP@127.0.0.1:${port}`,
		'-F0puftPnT',
		'-Ts',
	];
	const options = { cwd: '/', env: { LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] };
	expect(os.lsof.mock.calls).toEqual([
		[args, options],
		[args, options],
	]);
}

it('withholds the challenge until the host owns the exact connected pair', async () => {
	const { child, pending, root } = await holdSecondQuery();
	const { port, bound, accepted } = records();
	expectScopedQueries(port);
	expect(os.createConnection).toHaveBeenCalledOnce();
	expect(os.send).not.toHaveBeenCalled();
	child.complete(OWNER + accepted + bound);
	expect(await pending).toEqual({
		mode: 'native-boundary',
		live: 'blocked',
		outcome: 'pass',
		steps: {
			trial: 'ownership',
			phase: 'shutdown',
			ownership: 'pass',
			closure: 'pass',
			controls: 'pass',
			cleanup: 'pass',
		},
	});
	expect(os.send).toHaveBeenCalledOnce();
	expect(os.createConnection).toHaveBeenCalledOnce();
	expect(existsSync(root())).toBe(false);
});

const INVALID = [
	['wrong host', (row: string) => row.replace(`p${HOST_PID}`, 'p1')],
	['wrong user', (row: string) => row.replace('u501', 'u0')],
	['wildcard', (row: string) => row.replace('127.0.0.1', '*')],
	['wrong protocol', (row: string) => row.replace('PTCP', 'PUDP')],
	['duplicate', (row: string) => row + row],
	['truncation', (row: string) => row.slice(0, -1)],
	['extra output', (row: string) => row + 'private'],
] as const;

it.each(INVALID)('rejects %s before connecting', async (_, change) => {
	const { run } = setup();
	reply(({ bound }) => change(OWNER + bound));
	const report = await run(FLAGS_OWNED);
	expect(report).toMatchObject({ outcome: 'fail', steps: { ownership: 'listener-failed' } });
	expect(JSON.stringify(report)).not.toContain('private');
	expect(os.createConnection).not.toHaveBeenCalled();
});

const REPLACED = [
	['listener descriptor', (text: string) => text.replace('f12', 'f14')],
	['server port', (text: string) => text.replace(/:\d+->/, ':4096->')],
	['peer port', (text: string) => text.replace(`:${LOCAL_PORT}`, ':4097')],
	['connection state', (text: string) => text.replace('ESTABLISHED', 'CLOSE_WAIT')],
	['duplicate descriptor', (text: string) => text.replace('f13', 'f12')],
	['ambiguous peer', (text: string) => text + records().accepted],
	['missing peer', () => OWNER + records().bound],
] as const;

it.each(REPLACED)('closes without sending on changed or ambiguous %s', async (_, change) => {
	const { run } = setup();
	firstSnapshot();
	reply(({ bound, accepted }) => change(OWNER + bound + accepted));
	expect(await run(FLAGS_OWNED)).toMatchObject({
		outcome: 'fail',
		steps: { ownership: 'connection-failed', closure: 'pass', cleanup: 'pass' },
	});
	expect(os.createConnection).toHaveBeenCalledOnce();
	expect(connection().destroyed).toBe(true);
	expect(os.send).not.toHaveBeenCalled();
});

it.each(['host exit', 'local port changed', 'unsolicited data'])(
	'discards matching ownership records after %s',
	async (reason) => {
		const { run, children } = setup();
		firstSnapshot();
		reply(({ bound, accepted }) => {
			if (reason === 'host exit') children[0]?.emit('close');
			if (reason === 'local port changed') Object.assign(connection(), { localPort: 41123 });
			if (reason === 'unsolicited data') connection().push(Buffer.from('private'));
			return OWNER + bound + accepted;
		});
		const report = await run(FLAGS_OWNED);
		expect(report).toMatchObject({ outcome: 'fail', steps: { ownership: 'connection-failed' } });
		expect(os.send).not.toHaveBeenCalled();
		expect(connection().destroyed).toBe(true);
	},
);

it.each(['cancel', 'overflow', 'stderr', 'socket error', 'timeout'])(
	'stops the observer and withholds the challenge on %s',
	async (reason) => {
		const { cancel, root, child, pending } = await holdSecondQuery(reason === 'timeout');
		if (reason === 'cancel') cancel.abort();
		if (reason === 'stderr') child.stderr.write('private');
		if (reason === 'overflow') child.stdout.write('x'.repeat(513));
		if (reason === 'socket error') connection().emit('error', new Error('private'));
		if (reason === 'timeout') await vi.advanceTimersByTimeAsync(1_300);
		else child.emit('close', 0, null);
		const report = await pending;
		expect(report.outcome).toBe('fail');
		expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL');
		expect(os.send).not.toHaveBeenCalled();
		expect(JSON.stringify(report)).not.toContain('private');
		if (reason === 'timeout') {
			expect(report.steps).toMatchObject({
				ownership: 'helper-unconfirmed',
				closure: 'fail',
				cleanup: 'not run',
			});
			expect(existsSync(root())).toBe(true);
		}
	},
);
