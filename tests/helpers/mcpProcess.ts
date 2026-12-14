import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { expect, onTestFinished } from 'vitest';

const SERVER = resolve(import.meta.dirname, '../../src/mcp/server.ts');
const TIMEOUT_MS = 10_000;
const STDERR_LIMIT = 4096;

/** Narrow untrusted process output independently of the server's protocol implementation. */
export function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		throw new Error('Expected object.');
	return value as Record<string, unknown>;
}

function launch(args: string[], script: string, home?: string) {
	if (!isAbsolute(script)) throw new Error('Expected an absolute test entrypoint.');
	const child = spawn(process.execPath, [script, ...args], {
		cwd: tmpdir(),
		env: home ? { HOME: home, XDG_CONFIG_HOME: join(home, '.config') } : {},
		stdio: 'pipe',
		timeout: TIMEOUT_MS,
		killSignal: 'SIGKILL',
	});
	let stderr = '';
	child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
		stderr = (stderr + chunk).slice(0, STDERR_LIMIT);
	});
	const closed = new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
		child.once('error', reject);
		child.once('close', (code) => resolve({ code, stderr }));
	});
	onTestFinished(async () => {
		if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
		await closed;
	});
	const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
	return { input: child.stdin, output: lines[Symbol.asyncIterator](), closed };
}

/** Launch a finite interactive session from outside the project, with no inherited client settings. */
export function mcpProcess(args: string[], script = SERVER, home?: string) {
	const { input, output, closed } = launch(args, script, home);
	let sequence = 0;
	async function receive() {
		const line = await output.next();
		if (line.done) throw new Error('Unexpected EOF from server.');
		const response = object(JSON.parse(line.value));
		expect(response.jsonrpc).toBe('2.0');
		return response;
	}
	function send(message: unknown) {
		input.write(`${JSON.stringify(message)}\n`);
	}
	async function request(method: string, params: object = {}) {
		const id = ++sequence;
		send({ jsonrpc: '2.0', id, method, params });
		const response = await receive();
		expect(response.id).toBe(id);
		expect(response).not.toHaveProperty('error');
		return object(response.result);
	}
	async function finish() {
		input.end();
		expect((await output.next()).done).toBe(true);
		return closed;
	}
	return {
		request,
		send,
		receive,
		finish,
		raw: (line: string) => input.write(`${line}\n`),
		call: (name: string, args: object = {}) => request('tools/call', { name, arguments: args }),
	};
}

/** Workspace startup uses only the supplied synthetic developer home. */
export function workspaceProcess(home: string, workspace: string, ...flags: string[]) {
	return mcpProcess(['--workspace', workspace, ...flags], SERVER, home);
}

/** Send the initial handshake and keep the process alive for subsequent tool calls. */
export async function initialize(server: ReturnType<typeof mcpProcess>) {
	const result = await server.request('initialize', {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 'fixture', version: '1' },
	});
	server.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
	return result;
}

/** Require a single successful MCP text payload and decode its document result. */
export function payload(result: Record<string, unknown>) {
	expect(result.isError).not.toBe(true);
	if (!Array.isArray(result.content) || result.content.length !== 1)
		throw new Error('Expected one item.');
	const item = object(result.content[0]);
	expect(item.type).toBe('text');
	if (typeof item.text !== 'string') throw new Error('Expected text payload.');
	return object(JSON.parse(item.text));
}

/** Require a catalog of named tool definitions. */
export async function catalog(server: ReturnType<typeof mcpProcess>) {
	const { tools } = await server.request('tools/list');
	if (!Array.isArray(tools)) throw new Error('Expected tool catalog.');
	return tools.map(object);
}
