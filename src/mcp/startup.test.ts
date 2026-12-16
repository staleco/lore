import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { bindServer, parseBinding, StartupError } from './startup.ts';

it('parses workspace launches without opening a registry or approving a write', () => {
	expect(parseBinding(['--workspace=/app'])).toEqual({ workspace: '/app', readOnly: true });
	expect(parseBinding(['--workspace', '/app', '--read-write']).readOnly).toBe(false);
});

it('accepts one supported assertion only on an explicit read-only workspace launch', () => {
	const expected = `v1.${'a'.repeat(32)}.${'b'.repeat(64)}`;
	const option = `--expect-binding=${expected}`;
	const args = ['--workspace=/app', '--read-only'];
	expect(parseBinding([...args, option])).toEqual({ workspace: '/app', readOnly: true, expected });
	for (const invalid of [
		['--config=/policy', '--read-only', option],
		['--workspace=/app', option],
		['--workspace=/app', '--read-write', option],
		[...args, '--root=/docs', option],
		[...args, option, option],
		[...args, '--expect-binding'],
		[...args, '--expect-binding='],
		[...args, option.replace('v1.', 'v2.')],
		[...args, option.slice(0, -1)],
		[...args, `${option}0`],
		[...args, `${option.slice(0, -1)}z`],
	]) {
		expect(() => parseBinding(invalid)).toThrow();
	}
});

it('binds a policy read-only by default and accepts an equivalent root assertion', () => {
	const { policyPath, docsRoot } = syntheticProject();
	const server = bindServer(['--config', policyPath, `--root=${docsRoot}`]);
	expect(server.readOnly).toBe(true);
	expect(server.engine.describe().readOnly).toBe(true);
	expect(bindServer([`--config=${policyPath}`, '--read-write']).engine.describe().readOnly).toBe(
		false,
	);
});

it.each([
	{ args: ['--workspace', 'relative'] },
	{ args: ['--workspace=/app', '--root=/docs'] },
	{ args: ['--workspace=/app', '--config=/policy'] },
	{ args: ['--workspace=/app', '--workspace=/other'] },
	{ args: ['--workspace=/app', '--read-only', '--read-write'] },
	{ args: ['--workspace=/app', '--project=atlas'] },
	{ args: [] },
	{ args: ['--config', 'relative.json'] },
	{ args: ['--config', '--read-write'] },
	{ args: ['--config=/one', '--config=/two'] },
	{ args: ['--read-write', '--read-only'] },
	{ args: ['--root=/one'] },
	{ args: ['--other=private-input'] },
])('rejects ambiguous or incomplete launch options: $args', ({ args }) => {
	expect(() => bindServer(args)).toThrow(StartupError);
});

it('never treats --root as an override or leaks path details on failure', () => {
	const { policyPath } = syntheticProject();
	const { docsRoot } = syntheticProject('Meridian');
	expect(() => bindServer(['--config', policyPath, '--root', docsRoot])).toThrow(
		/^Cannot bind project\. Check the policy and documentation root\.$/,
	);
});
