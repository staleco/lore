import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { bindServer, parseBinding, StartupError } from './startup.ts';

it('parses workspace launches without opening a registry or approving a write', () => {
	expect(parseBinding(['--workspace=/app'])).toEqual({ workspace: '/app', readOnly: true });
	expect(parseBinding(['--workspace', '/app', '--read-write']).readOnly).toBe(false);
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
