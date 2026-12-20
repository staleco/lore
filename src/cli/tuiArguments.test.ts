import { describe, expect, it } from 'vitest';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';
import { tuiArguments } from './tuiArguments.ts';

describe('tuiArguments', () => {
	it('accepts browse selectors, onboard subcommand and optional --debug flag', () => {
		expect(parseCommand(['tui', '--workspace', '/example/atlas'])).toEqual({
			name: 'tui',
			command: { mode: 'browse', debug: false, workspace: '/example/atlas' },
		});
		expect(tuiArguments(['--project', 'atlas', '--debug'])).toEqual({
			mode: 'browse',
			debug: true,
			project: 'atlas',
		});
		expect(
			tuiArguments([
				'--config',
				'/example/atlas/lore.config.json',
				'--root',
				'/example/atlas/docs',
			]),
		).toEqual({
			mode: 'browse',
			debug: false,
			config: '/example/atlas/lore.config.json',
			root: '/example/atlas/docs',
		});
		expect(tuiArguments(['onboard'])).toEqual({ mode: 'onboard', debug: false });
		expect(tuiArguments(['onboard', '--debug'])).toEqual({ mode: 'onboard', debug: true });
		expect(tuiArguments(['onboard', '--workspace', '/example/atlas', '--debug'])).toEqual({
			mode: 'onboard',
			debug: true,
			workspace: '/example/atlas',
		});
	});

	it('rejects missing, conflicting, relative or invalid onboard options', () => {
		expect(() => tuiArguments([])).toThrow(UsageError);
		expect(() => tuiArguments(['--workspace', '/example/atlas', '--project', 'atlas'])).toThrow(
			UsageError,
		);
		expect(() => tuiArguments(['--root', '/example/atlas/docs'])).toThrow(UsageError);
		expect(() => tuiArguments(['--config', 'relative/lore.config.json'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--project', 'atlas'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--workspace', 'relative/atlas'])).toThrow(UsageError);
		expect(() => tuiArguments(['onboard', '--workspace', '/example/.git'])).toThrow(UsageError);
		expect(() => tuiArguments(['extra', '--project', 'atlas'])).toThrow(UsageError);
	});
});
