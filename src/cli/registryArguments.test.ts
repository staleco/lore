import { expect, it } from 'vitest';
import { MAX_REPOSITORIES } from '../registry/validation.ts';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';

it('requires explicit consent to record a writable preference', () => {
	const args = ['project', 'add', 'atlas', '--config=/atlas/policy', '--root', '/atlas/docs'];
	expect(parseCommand(args)).toMatchObject({ command: { id: 'atlas', readOnly: true } });
	expect(parseCommand([...args, '--read-write'])).toMatchObject({
		command: { readOnly: false, policyPath: '/atlas/policy', docsRoot: '/atlas/docs' },
	});
});

it('collects mixed --repo spellings only for registration and linking', () => {
	const paths = ['--repo=/web', '--repo', '/api checkout'];
	const repositories = ['/web', '/api checkout'];
	const add = ['project', 'add', 'atlas', '--config=/atlas/policy'];
	expect(parseCommand([...add, ...paths])).toMatchObject({
		command: { action: 'add', readOnly: true, repositories },
	});
	expect(parseCommand(['link', 'atlas', ...paths])).toMatchObject({
		command: { action: 'link', repositories },
	});
	expect(() => parseCommand([...add, ...paths, '--read-write', '--read-write'])).toThrow(
		UsageError,
	);
	expect(() => parseCommand(['unlink', ...paths])).toThrow(UsageError);
});

it('bounds the number of supplied paths before resolving aliases', () => {
	const paths = Array<string>(MAX_REPOSITORIES + 1).fill('--repo=/app');
	expect(() => parseCommand(['link', 'atlas', ...paths])).toThrow(UsageError);
});

it('parses project remove and edit commands', () => {
	expect(parseCommand(['project', 'remove', 'atlas'])).toEqual({
		name: 'registry',
		command: { action: 'remove', id: 'atlas', unlink: false },
	});
	expect(parseCommand(['project', 'remove', 'atlas', '--unlink'])).toEqual({
		name: 'registry',
		command: { action: 'remove', id: 'atlas', unlink: true },
	});
	expect(parseCommand(['edit'])).toEqual({
		name: 'registry',
		command: { action: 'edit' },
	});
	expect(parseCommand(['discovery'])).toEqual({
		name: 'registry',
		command: { action: 'discovery-get' },
	});
	expect(parseCommand(['discovery', 'set', 'assisted'])).toEqual({
		name: 'registry',
		command: { action: 'discovery-set', mode: 'assisted' },
	});
	expect(parseCommand(['discovery', 'set', 'explicit'])).toEqual({
		name: 'registry',
		command: { action: 'discovery-set', mode: 'explicit' },
	});
});

it.each([
	['init', '--force'],
	['init', '--registry-only', '--registry-only'],
	['init', '--registry-only', 'atlas'],
	['edit', '--force'],
	['edit', 'atlas'],
	['discovery', 'assisted'],
	['discovery', 'set'],
	['discovery', 'set', 'automatic'],
	['discovery', 'set', 'assisted', 'extra'],
	['project', 'add', 'atlas'],
	['project', 'add', 'atlas', '--config', 'relative'],
	['project', 'add', 'atlas', '--config=/one', '--config=/two'],
	['project', 'add', 'atlas', '--config=/one', '--repo=/web', '--repo=relative'],
	['project', 'add', 'atlas', '--config=/one', '--repo=/web', '--repo'],
	['project', 'show', 'atlas', 'other'],
	['project', 'list', '--read-write'],
	['project', 'remove'],
	['project', 'remove', 'bad ID'],
	['project', 'remove', 'atlas', '--unlink', '--unlink'],
	['project', 'remove', 'atlas', '--force'],
	['project', 'remove', 'atlas', 'extra'],
	['project', 'delete', 'atlas'],
	['link', 'atlas'],
	['link', 'atlas', '--repo', './app'],
	['link', 'atlas', '--repo=/web', '--repo='],
	['link', 'atlas', '--repo=/web', '--repo=/api', '--read-write'],
	['link', 'bad ID', '--repo=/app'],
	['unlink', 'atlas', '--repo', '/app'],
	['unlink', '--repo=/app', '--force'],
])('rejects incomplete or conflicting registry arguments %#', (...args) => {
	expect(() => parseCommand(args)).toThrow(UsageError);
});
