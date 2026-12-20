import { describe, expect, it } from 'vitest';
import { formatCliStderr, formatCliStdout, supportsColor } from './theme.ts';

describe('supportsColor', () => {
	it('enables color only for interactive TTYs when NO_COLOR is unset', () => {
		expect(supportsColor({ isTTY: true, env: { TERM: 'xterm-256color' } })).toBe(true);
		expect(supportsColor({ isTTY: false, env: { TERM: 'xterm-256color' } })).toBe(false);
		expect(supportsColor({ isTTY: true, env: { NO_COLOR: '1' } })).toBe(false);
		expect(supportsColor({ isTTY: true, env: { NO_COLOR: '' } })).toBe(false);
		expect(supportsColor({ isTTY: true, env: { TERM: 'dumb' } })).toBe(false);
	});
});

describe('formatCliStdout', () => {
	it('returns plain text unchanged when color is disabled', () => {
		const raw = 'Lore Doctor\nPASS  Local installation\nFAIL  MCP probe\n';
		expect(formatCliStdout(raw, ['doctor'], false)).toBe(raw);
	});

	it('styles doctor findings, status key-values and document lists when enabled', () => {
		const doctor = formatCliStdout(
			'Lore Doctor\nPASS  Entrypoint\nFAIL  Probe\n',
			['doctor'],
			true,
		);
		expect(doctor).toContain('\x1b[1m\x1b[38;2;107;147;255mLore Doctor\x1b[0m');
		expect(doctor).toContain('\x1b[1m\x1b[38;2;76;211;150mPASS\x1b[0m');
		expect(doctor).toContain('\x1b[1m\x1b[38;2;240;138;176mFAIL\x1b[0m');

		const list = formatCliStdout(
			'decisions/0001-queue.md [accepted] — Use queue\n',
			['list', '--project', 'atlas'],
			true,
		);
		expect(list).toContain('38;2;107;147;255mdecisions/0001-queue.md');
		expect(list).toContain('38;2;76;211;150m[accepted]');
	});

	it('leaves raw Markdown output from read commands untouched', () => {
		const markdown = '# Heading\n\nPASS  not a doctor check\n';
		expect(formatCliStdout(markdown, ['read', 'overview.md'], true)).toBe(markdown);
		expect(formatCliStdout(markdown, ['adr', 'read', '1'], true)).toBe(markdown);
	});

	it('never injects ANSI escape codes when --json is passed on a TTY', () => {
		const json = JSON.stringify({ name: 'lore', version: '0.0.0', status: 'PASS' }, null, 2);
		expect(formatCliStdout(json, ['version', '--json'], true)).toBe(json);
		expect(formatCliStdout(json, ['list', '--project', 'atlas', '--json'], true)).toBe(json);
		expect(formatCliStdout(json, ['policy', 'template'], true)).toBe(json);
	});
});

describe('formatCliStderr', () => {
	it('styles WARN and FAIL lines only when enabled', () => {
		const raw = 'WARN: Binding unspecified.\nFAIL: Probe failed.\n';
		expect(formatCliStderr(raw, false)).toBe(raw);
		const styled = formatCliStderr(raw, true);
		expect(styled).toContain('38;2;242;180;80mWARN:');
		expect(styled).toContain('38;2;240;138;176mFAIL:');
	});
});
