import { INITIALIZE, ProbeProtocol } from '../../../src/diagnostics/probeProtocol.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import { JSON_RPC } from '../../../src/mcp/types.ts';
import type { Project } from './cli.ts';
import { check, run, type Sandbox } from './environment.ts';

function requests(content: string) {
	const messages = [
		{ method: 'notifications/initialized' },
		{ id: 2, method: 'ping' },
		{ id: 3, method: 'tools/list' },
		{ id: 4, method: 'tools/call', params: { name: 'describe_docs' } },
	];
	const calls = [
		{ name: 'read_doc', arguments: { path: 'guide.md' } },
		{ name: 'write_doc', arguments: { path: 'new.md', content: 'blocked' } },
		{ name: 'edit_doc', arguments: { path: 'guide.md', target: content, replacement: 'blocked' } },
	];
	const frames = [
		...messages,
		...calls.map((params, index) => ({ id: index + 5, method: 'tools/call', params })),
	];
	return (
		INITIALIZE +
		frames.map((frame) => `${JSON.stringify({ jsonrpc: JSON_RPC, ...frame })}\n`).join('')
	);
}

function toolResult(line: string, id: number, denied: boolean) {
	const frame: unknown = JSON.parse(line);
	check(
		isRecord(frame) &&
			frame.jsonrpc === JSON_RPC &&
			frame.id === id &&
			!('error' in frame) &&
			isRecord(frame.result),
		'Invalid MCP response.',
	);
	const { content, isError } = frame.result;
	check(
		Array.isArray(content) &&
			content.length === 1 &&
			isRecord(content[0]) &&
			content[0].type === 'text' &&
			typeof content[0].text === 'string',
		'Invalid MCP tool payload.',
	);
	check((isError ?? false) === denied, 'Unexpected MCP tool result.');
	return content[0].text;
}

export function verifyTranscript(stdout: string, version: string, content: string) {
	const lines = stdout.split('\n');
	check(lines.length === 8 && lines.at(-1) === '', 'Unexpected MCP stdout or frame count.');
	const protocol = new ProbeProtocol();
	for (const line of lines.slice(0, 4)) protocol.receive(line);
	const facts = protocol.finish();
	check(facts.state === 'available' && facts.version === version, 'Wrong MCP identity.');
	const read: unknown = JSON.parse(toolResult(lines[4] ?? '', 5, false));
	check(isRecord(read) && read.content === content && read.path === 'guide.md', 'Wrong MCP read.');
	for (const id of [6, 7]) {
		const denial = toolResult(lines[id - 1] ?? '', id, true);
		check(denial.includes('read-only'), 'Missing read-only denial.');
	}
}

export function checkServer(box: Sandbox, target: Project, version: string) {
	const args = ['--workspace', target.cwd];
	const { stdout, stderr } = run(box, 'lore-mcp', args, { input: requests(target.content) });
	check(!stderr, 'Unexpected MCP diagnostics.');
	verifyTranscript(stdout, version, target.content);
}

export function checkStartup(box: Sandbox, target: Project) {
	for (const args of [[], ['--workspace', box.cwd], ['--workspace', target.cwd, '--read-write']]) {
		const { stdout, stderr } = run(box, 'lore-mcp', args, { expected: 1 });
		check(
			!stdout && stderr.startsWith('[lore]') && !stderr.includes(box.root),
			'Unsafe MCP startup.',
		);
	}
}
