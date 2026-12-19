import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { addProject } from '../../../src/registry/projects.ts';
import { initializeRegistry } from '../../../src/registry/storage.ts';

const SERVER_SCRIPT = resolve(import.meta.dirname, '../../../src/mcp/server.ts');
const CHILD_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const PROTOCOL_VERSION = '2025-06-18';

export type WriteVerifyStep = 'fixtures' | 'readOnlyDenial' | 'dualConsentWrite' | 'cleanup';
export type StepOutcome = 'not run' | 'pass' | 'fail';

export interface WriteVerifyReport {
	readonly mode: 'synthetic';
	readonly outcome: 'pass' | 'fail' | 'refused';
	readonly steps: Record<WriteVerifyStep, StepOutcome>;
}

interface JsonRpcResponse {
	readonly id?: number | string | null;
	readonly result?: Record<string, unknown>;
	readonly error?: Record<string, unknown>;
}

const INITIAL_DOC = '# Live check\n\nInitial line.\ntoken and token.\n';
const EXPECTED_DOC = '# Live check\n\nEdited line.\nverified and verified.\n';
const OWNERSHIP_DOC = [
	'---',
	"number: '0004'",
	'title: Map ownership',
	'status: accepted',
	'---',
	'',
	'# Map ownership',
	'',
	'The cartography team owns the base map and its layer schemas.',
	'',
].join('\n');

function createPolicyJson(): string {
	return `${JSON.stringify(
		{
			docsRoot: './docs',
			allowedExtensions: ['.md'],
			excludedPaths: ['private'],
			limits: {
				maxDocBytes: 65536,
				defaultListLimit: 10,
				maxListLimit: 25,
				defaultSearchLimit: 5,
				maxSearchLimit: 20,
				defaultMatchesPerFile: 2,
				maxMatchesPerFile: 5,
				maxLineSnippetChars: 120,
			},
			adr: { directory: 'decisions', digits: 4, bucketSize: null },
			categories: { decisions: 'Atlas synthetic decisions.' },
			conventions: ['Synthetic dual-consent write fixture.'],
		},
		null,
		2,
	)}\n`;
}

function seedFixture() {
	const rawRoot = mkdtempSync(join(tmpdir(), 'lore-rw-verify-'));
	chmodSync(rawRoot, 0o700);
	const root = realpathSync.native(rawRoot);
	const xdg = join(root, 'xdg');
	const registryDir = join(xdg, 'lore');
	const checkout = join(root, 'atlas-rw');
	const docsDir = join(checkout, 'docs');
	mkdirSync(xdg, { mode: 0o700 });
	mkdirSync(join(docsDir, 'decisions'), { recursive: true });

	const policyPath = join(checkout, 'lore.config.json');
	writeFileSync(policyPath, createPolicyJson(), 'utf8');
	writeFileSync(join(docsDir, 'decisions', '0004-ownership.md'), OWNERSHIP_DOC, 'utf8');

	initializeRegistry(registryDir);
	addProject(registryDir, {
		id: 'atlas-rw',
		policyPath,
		readOnly: false,
		repositories: [checkout],
	});
	return { root, xdg, checkout, docsDir };
}

function runSession(
	args: readonly string[],
	env: NodeJS.ProcessEnv,
	frames: readonly Record<string, unknown>[],
): readonly JsonRpcResponse[] {
	const input = `${frames.map((frame) => JSON.stringify(frame)).join('\n')}\n`;
	const child = spawnSync(process.execPath, [SERVER_SCRIPT, ...args], {
		input,
		env,
		encoding: 'utf8',
		timeout: CHILD_TIMEOUT_MS,
		killSignal: 'SIGKILL',
		maxBuffer: MAX_OUTPUT_BYTES,
	});
	if (child.error || child.signal || child.status !== 0 || child.stderr !== '') {
		throw new Error('MCP server exited unexpectedly.');
	}
	return child.stdout
		.trim()
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line) as JsonRpcResponse);
}

function initFrames(): readonly Record<string, unknown>[] {
	return [
		{
			jsonrpc: '2.0',
			id: 1,
			method: 'initialize',
			params: {
				protocolVersion: PROTOCOL_VERSION,
				capabilities: {},
				clientInfo: { name: 'dual-consent-verify', version: '1' },
			},
		},
		{ jsonrpc: '2.0', method: 'notifications/initialized' },
		{ jsonrpc: '2.0', id: 2, method: 'tools/list' },
	];
}

function toolPayload(response: JsonRpcResponse | undefined): Record<string, unknown> {
	const content = response?.result?.content;
	if (!Array.isArray(content) || typeof content[0]?.text !== 'string') {
		throw new Error('Missing text payload.');
	}
	return JSON.parse(content[0].text) as Record<string, unknown>;
}

function verifyReadOnlyDenial(checkout: string, docsDir: string, env: NodeJS.ProcessEnv): void {
	const responses = runSession(['--workspace', checkout], env, [
		...initFrames(),
		{
			jsonrpc: '2.0',
			id: 3,
			method: 'tools/call',
			params: { name: 'write_doc', arguments: { path: 'notes/denied.md', content: 'nope' } },
		},
		{
			jsonrpc: '2.0',
			id: 4,
			method: 'tools/call',
			params: {
				name: 'edit_doc',
				arguments: {
					path: 'decisions/0004-ownership.md',
					target: 'Map ownership',
					replacement: 'Changed',
				},
			},
		},
	]);
	const tools = responses[1]?.result?.tools;
	if (!Array.isArray(tools) || tools.length !== 5) throw new Error('Expected 5 read-only tools.');
	if (responses[2]?.result?.isError !== true || responses[3]?.result?.isError !== true) {
		throw new Error('Expected read-only mutation denial.');
	}
	if (existsSync(join(docsDir, 'notes', 'denied.md'))) throw new Error('Unexpected denied file.');
	if (readFileSync(join(docsDir, 'decisions', '0004-ownership.md'), 'utf8') !== OWNERSHIP_DOC) {
		throw new Error('Read-only document changed.');
	}
}

function verifyDualConsentWrites(checkout: string, docsDir: string, env: NodeJS.ProcessEnv): void {
	const responses = runSession(['--workspace', checkout, '--read-write'], env, [
		...initFrames(),
		{
			jsonrpc: '2.0',
			id: 3,
			method: 'tools/call',
			params: {
				name: 'write_doc',
				arguments: { path: 'notes/live-check.md', content: INITIAL_DOC },
			},
		},
		{
			jsonrpc: '2.0',
			id: 4,
			method: 'tools/call',
			params: { name: 'write_doc', arguments: { path: 'notes/live-check.md', content: 'clobber' } },
		},
		{
			jsonrpc: '2.0',
			id: 5,
			method: 'tools/call',
			params: {
				name: 'edit_doc',
				arguments: {
					path: 'notes/live-check.md',
					target: 'Initial line.',
					replacement: 'Edited line.',
				},
			},
		},
		{
			jsonrpc: '2.0',
			id: 6,
			method: 'tools/call',
			params: {
				name: 'edit_doc',
				arguments: {
					path: 'notes/live-check.md',
					target: 'token',
					replacement: 'verified',
					replaceAll: true,
				},
			},
		},
	]);
	const tools = responses[1]?.result?.tools;
	if (!Array.isArray(tools) || tools.length !== 7) throw new Error('Expected 7 read-write tools.');
	const created = toolPayload(responses[2]);
	if (created.created !== true || created.path !== 'notes/live-check.md') {
		throw new Error('Unexpected write_doc payload.');
	}
	if (responses[3]?.result?.isError !== true) throw new Error('Expected overwrite refusal.');
	if (toolPayload(responses[4]).replacements !== 1) throw new Error('Expected 1 edit replacement.');
	if (toolPayload(responses[5]).replacements !== 2) throw new Error('Expected 2 replaceAll edits.');
	if (readFileSync(join(docsDir, 'notes', 'live-check.md'), 'utf8') !== EXPECTED_DOC) {
		throw new Error('Edited file contents did not match.');
	}
}

/** Run a self-contained synthetic dual-consent write/edit verification with automatic cleanup. */
export function runDualConsentVerification(args: readonly string[]): WriteVerifyReport {
	const steps: Record<WriteVerifyStep, StepOutcome> = {
		fixtures: 'not run',
		readOnlyDenial: 'not run',
		dualConsentWrite: 'not run',
		cleanup: 'not run',
	};
	if (args.length !== 1 || args[0] !== '--synthetic') {
		return { mode: 'synthetic', outcome: 'refused', steps };
	}

	let root: string | undefined;
	let failed = false;
	try {
		steps.fixtures = 'fail';
		const seeded = seedFixture();
		root = seeded.root;
		steps.fixtures = 'pass';

		const env: NodeJS.ProcessEnv = { HOME: seeded.root, XDG_CONFIG_HOME: seeded.xdg };
		steps.readOnlyDenial = 'fail';
		verifyReadOnlyDenial(seeded.checkout, seeded.docsDir, env);
		steps.readOnlyDenial = 'pass';

		steps.dualConsentWrite = 'fail';
		verifyDualConsentWrites(seeded.checkout, seeded.docsDir, env);
		steps.dualConsentWrite = 'pass';
	} catch {
		failed = true;
	} finally {
		if (root) {
			steps.cleanup = 'fail';
			try {
				rmSync(root, { recursive: true, force: true });
				if (!existsSync(root)) steps.cleanup = 'pass';
				else failed = true;
			} catch {
				failed = true;
			}
		}
	}
	const passed = !failed && Object.values(steps).every((state) => state === 'pass');
	return { mode: 'synthetic', outcome: passed ? 'pass' : 'fail', steps };
}

if (import.meta.main) {
	const report = runDualConsentVerification(process.argv.slice(2));
	process.stdout.write(`${JSON.stringify(report)}\n`);
	process.exitCode = report.outcome === 'pass' ? 0 : report.outcome === 'refused' ? 2 : 1;
}
