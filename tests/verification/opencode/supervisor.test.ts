import { expect, it, onTestFinished } from 'vitest';
import { environment, PrivateTree } from './environment.ts';
import { supervisor } from './supervisor.ts';

function setup() {
	const tree = new PrivateTree();
	const env = environment(tree);
	const children = supervisor(env, new AbortController().signal);
	onTestFinished(async () => {
		await children.close();
		tree.remove();
	});
	return { children, env };
}

it('limits the child to generated paths and a fresh working directory', async () => {
	const { children, env } = setup();
	const source = `
		const env = { ...process.env };
		if (process.platform === 'darwin') delete env.__CF_USER_TEXT_ENCODING;
		const expected = JSON.parse(process.argv[1]);
		const isolated = require('node:util').isDeepStrictEqual(env, expected)
			&& process.cwd() === expected.HOME
			&& !process.permission.has('child')
			&& !process.permission.has('fs.write', expected.HOME);
		process.stdout.write(isolated ? 'isolated\\n' : 'unexpected access\\n');
	`;
	const child = children.start(['-e', source, JSON.stringify(env)]);
	expect(await child.request()).toBe('isolated');
	await child.finish();
});

it.each([
	['nonzero exit', 'process.exitCode = 1', 'exit'],
	['unexpected stderr', `process.stderr.write('synthetic-secret')`, 'exit'],
	['output before newline', `process.stdout.write('x'.repeat(200000))`, 'overflow'],
	['unsolicited frame', `process.stdout.write('one\\ntwo\\n')`, 'protocol'],
	['invalid UTF-8', 'process.stdout.write(Buffer.from([255, 10]))', 'protocol'],
])('stops on %s and confirms closure without logging child data', async (_, source, issue) => {
	const { children } = setup();
	const child = children.start(['-e', source]);
	await expect(child.request()).rejects.toThrow(issue);
	await children.close();
});

it('bounds a silent startup and refuses launches after shutdown', async () => {
	const { children } = setup();
	const child = children.start(['-e', 'process.stdin.resume()'], 25);
	await expect(child.request()).rejects.toThrow('timeout');
	await children.close();
	expect(() => children.start(['-e', ''])).toThrow();
});

it('caps the number of launches even when previous children exited cleanly', async () => {
	const { children } = setup();
	for (let count = 0; count < 3; count++) {
		const child = children.start(['-e', `process.stdout.write('ok\\n')`]);
		expect(await child.request()).toBe('ok');
		await child.finish();
	}
	expect(() => children.start(['-e', ''])).toThrow();
});
