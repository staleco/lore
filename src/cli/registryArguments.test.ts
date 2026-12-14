import { expect, it } from 'vitest';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';

it('requires explicit consent to record a writable preference', () => {
	const args = ['project', 'add', 'atlas', '--config=/atlas/policy', '--root', '/atlas/docs'];
	expect(parseCommand(args)).toMatchObject({ command: { id: 'atlas', readOnly: true } });
	expect(parseCommand([...args, '--read-write'])).toMatchObject({
		command: { readOnly: false, policyPath: '/atlas/policy', docsRoot: '/atlas/docs' },
	});
});

it.each([
	['init', '--force'],
	['project', 'add', 'atlas'],
	['project', 'add', 'atlas', '--config', 'relative'],
	['project', 'add', 'atlas', '--config=/one', '--config=/two'],
	['project', 'show', 'atlas', 'other'],
	['project', 'list', '--read-write'],
	['project', 'delete', 'atlas'],
	['link', 'atlas'],
	['link', 'atlas', '--repo', './app'],
	['link', 'bad ID', '--repo=/app'],
	['unlink', 'atlas', '--repo', '/app'],
	['unlink', '--repo=/app', '--force'],
])('rejects incomplete or conflicting registry arguments %#', (...args) => {
	expect(() => parseCommand(args)).toThrow(UsageError);
});
