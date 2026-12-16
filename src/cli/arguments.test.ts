import { expect, it } from 'vitest';
import { parseCommand } from './arguments.ts';
import { UsageError } from './options.ts';

it.each([
	['search', '--workspace=/app'],
	['search', ' \t', '--workspace=/app'],
	['search', 'topic', 'extra', '--workspace=/app'],
	['search', 'topic', '--workspace=/app', '--workspace=/other'],
	['search', 'topic', '--workspace=/app', '--project=atlas'],
	['search', 'topic', '--workspace=/app', '--read-write'],
	['read', 'guide.md'],
	['read', 'guide.md', '--workspace', 'relative'],
	['read', 'guide.md', '--workspace=/app/.git'],
	['read', 'guide.md', '--workspace=/app', '--config=/policy'],
	['read', '--unknown', '--workspace=/app'],
	['read', '/guide.md', '--workspace=/app'],
	['read', 'notes/../guide.md', '--workspace=/app'],
	['read', 'notes\\guide.md', '--workspace=/app'],
	['read', '.hidden/guide.md', '--workspace=/app'],
])('rejects invalid document arguments before binding: %s %s', (...argv) => {
	expect(() => parseCommand(argv)).toThrow(UsageError);
});

it.each([
	['antigravity', '/example/.agents/mcp_config.json'],
	['cursor', '/example/.cursor/mcp.json'],
	['vscode', '/example/.vscode/mcp.json'],
])('accepts an explicit %s file alongside an independent workspace', (platform, file) => {
	expect(
		parseCommand([
			'status',
			`--platform=${platform}`,
			'--client-config',
			file,
			'--server=notes',
			'--workspace=/app',
		]),
	).toEqual({
		name: 'status',
		target: { workspace: '/app', client: { platform, file, server: 'notes' } },
	});
});

it('keeps Claude Code configuration, snapshot and project arguments independent', () => {
	expect(
		parseCommand([
			'status',
			'--platform=claude-code',
			'--client-config=/app/.mcp.json',
			'--client-status-stdin',
			'--server=notes',
			'--workspace=/app/src',
		]),
	).toEqual({
		name: 'status',
		target: {
			workspace: '/app/src',
			client: { platform: 'claude-code', file: '/app/.mcp.json', server: 'notes', stdin: true },
		},
	});
});

it('accepts a single Codex export alongside an independent probe selector', () => {
	expect(
		parseCommand([
			'status',
			'--platform=codex',
			'--client-registration-stdin',
			'--workspace=/app',
			'--server=notes',
		]),
	).toEqual({
		name: 'status',
		target: { workspace: '/app', client: { platform: 'codex', server: 'notes' } },
	});
});

it('accepts an explicit workspace with independent client inspection', () => {
	expect(parseCommand(['status', '--workspace=/app/src', '--platform', 'opencode'])).toEqual({
		name: 'status',
		target: { workspace: '/app/src', client: { platform: 'opencode', stdin: false } },
	});
});

it('accepts a named status target independently of client options', () => {
	expect(parseCommand(['status', '--project=atlas', '--platform', 'opencode'])).toEqual({
		name: 'status',
		target: { project: 'atlas', client: { platform: 'opencode', stdin: false } },
	});
});

it('keeps explicit policy and client targets separate', () => {
	expect(
		parseCommand([
			'doctor',
			'--platform',
			'opencode',
			'--config=/atlas/policy.json',
			'--root',
			'/atlas/docs',
			'--client-config',
			'/settings/opencode.jsonc',
			'--server',
			'notes',
			'--client-status-stdin',
		]),
	).toEqual({
		name: 'doctor',
		target: {
			binding: { policyPath: '/atlas/policy.json', docsRoot: '/atlas/docs' },
			client: {
				platform: 'opencode',
				file: '/settings/opencode.jsonc',
				server: 'notes',
				stdin: true,
			},
		},
	});
});

it.each([
	['doctor', '--workspace=/app'],
	['status', '--workspace', 'relative'],
	['status', '--workspace=/app/../other'],
	['status', '--workspace=/app/.git'],
	['status', '--workspace=/app', '--config=/policy'],
	['status', '--workspace=/app', '--project=atlas'],
	['status', '--workspace=/app', '--root=/docs'],
	['status', '--workspace=/app', '--workspace=/other'],
	['status', '--workspace=/app', '--read-write'],
	['doctor', '--project', 'atlas'],
	['status', '--project', 'atlas', '--config', '/policy'],
	['status', '--project', 'atlas', '--root', '/docs'],
	['status', '--project', 'atlas', '--project', 'meridian'],
	['status', '--project', '../atlas'],
	['version', '--config', '/private'],
	['doctor', '--platform', 'unsupported'],
	['status', '--platform=vscode'],
	['doctor', '--platform=vscode', '--client-config=.mcp.json'],
	['status', '--platform=vscode', '--client-config=/file', '--client-status-stdin'],
	['doctor', '--platform=vscode', '--client-config=/file', '--client-registration-stdin'],
	['status', '--platform=vscode', '--client-config=/file', '--server= '],
	['status', '--platform=cursor'],
	['doctor', '--platform=cursor', '--client-config=.cursor/mcp.json'],
	['status', '--platform=cursor', '--client-config=/file', '--client-status-stdin'],
	['doctor', '--platform=cursor', '--client-config=/file', '--client-registration-stdin'],
	['status', '--platform=cursor', '--client-config=/file', '--server= '],
	['status', '--platform=antigravity'],
	['doctor', '--platform=antigravity', '--client-config=mcp_config.json'],
	['status', '--platform=antigravity', '--client-config=/file', '--client-status-stdin'],
	['doctor', '--platform=antigravity', '--client-config=/file', '--client-registration-stdin'],
	['status', '--platform=antigravity', '--client-config=/file', '--server= '],
	['status', '--platform=claude-code'],
	['doctor', '--platform=claude-code', '--client-status-stdin'],
	['status', '--platform=claude-code', '--client-config=.mcp.json'],
	[
		'status',
		'--platform=claude-code',
		'--client-config=/app/.mcp.json',
		'--client-registration-stdin',
	],
	['status', '--platform', 'codex'],
	['status', '--client-registration-stdin'],
	['status', '--platform=opencode', '--client-registration-stdin'],
	['doctor', '--platform=codex', '--client-registration-stdin', '--client-status-stdin'],
	['doctor', '--platform=codex', '--client-registration-stdin', '--client-config=/example'],
	['status', '--platform=codex', '--client-registration-stdin', '--client-registration-stdin'],
	['status', '--platform=codex', '--client-registration-stdin', '--server= '],
	['status', '--read-write'],
	['status', '--client-status-stdin'],
	['doctor', '--server', 'notes'],
	['status', '--config', '/one', '--config=/two'],
	['doctor', '--root', '/tree'],
	['status', '--config', 'relative.json'],
	['status', '--platform', 'opencode', '--client-config', 'relative.jsonc'],
	['status', '--platform'],
])('rejects invalid command arguments: %s %s', (...argv) => {
	expect(() => parseCommand(argv)).toThrow(UsageError);
});
