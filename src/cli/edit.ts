import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyRegistryEdit } from '../registry/edit.ts';
import { RegistryError, registryFailure } from '../registry/errors.ts';
import { PRIVATE_FILE, registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import { MAX_REGISTRY_BYTES } from '../registry/types.ts';
import { encodeRegistry } from '../registry/validation.ts';
import type { Output } from './output.ts';

const PRIVATE_DIRECTORY = 0o700;
const DOUBLE_QUOTE_ESCAPES = new Set(['"', '\\', '$', '`']);
const INTERACTIVE_REQUIRED =
	'Interactive terminal required. Run lore edit in a TTY or use lore project and link commands.';
const MISSING_EDITOR = 'No editor configured. Set VISUAL or EDITOR and retry.';
const INVALID_EDITOR = 'Invalid VISUAL or EDITOR command. Check quoting and executable path.';
const LAUNCH_FAILED = 'Failed to start editor. Check VISUAL or EDITOR and retry.';
const EDITOR_ABORTED = 'Editor exited without saving. Registry unchanged.';
const MISSING_EDITED_FILE = 'Edited registry copy is missing or invalid. Registry unchanged.';

class EditorError extends Error {}

export interface EditorCommand {
	readonly command: string;
	readonly args: readonly string[];
}

export type EditorRunner = (filePath: string) => void;

export interface EditOptions {
	readonly directory?: string;
	readonly env?: Readonly<Record<string, string | undefined>>;
	readonly interactive?: boolean;
	readonly editor?: EditorRunner;
}

interface ParseState {
	readonly tokens: string[];
	token: string;
	active: boolean;
	quote: "'" | '"' | undefined;
}

function consumeUnquoted(raw: string, index: number, state: ParseState): number {
	const char = raw[index];
	if (char === undefined) return index;
	if (/\s/.test(char)) {
		if (state.active) state.tokens.push(state.token);
		state.token = '';
		state.active = false;
		return index;
	}
	if (char === "'" || char === '"') {
		state.quote = char;
		state.active = true;
		return index;
	}
	if (char === '\\') {
		const escaped = raw[index + 1];
		if (escaped === undefined) throw new EditorError(INVALID_EDITOR);
		state.token += escaped;
		state.active = true;
		return index + 1;
	}
	state.token += char;
	state.active = true;
	return index;
}

function consumeQuoted(raw: string, index: number, state: ParseState): number {
	const char = raw[index];
	if (char === undefined) return index;
	if (char === state.quote) {
		state.quote = undefined;
		return index;
	}
	if (state.quote === '"' && char === '\\') {
		const next = raw[index + 1];
		if (next !== undefined && DOUBLE_QUOTE_ESCAPES.has(next)) {
			state.token += next;
			return index + 1;
		}
	}
	state.token += char;
	return index;
}

/** Parse VISUAL or EDITOR into an executable and arguments without invoking a shell. */
export function parseEditorCommand(raw: string): EditorCommand {
	if (raw.includes('\0')) throw new EditorError(INVALID_EDITOR);
	const state: ParseState = { tokens: [], token: '', active: false, quote: undefined };
	for (let index = 0; index < raw.length; index++) {
		index = state.quote ? consumeQuoted(raw, index, state) : consumeUnquoted(raw, index, state);
	}
	if (state.quote) throw new EditorError(INVALID_EDITOR);
	if (state.active) state.tokens.push(state.token);
	const [command, ...args] = state.tokens;
	if (!command) throw new EditorError(INVALID_EDITOR);
	return { command, args };
}

function resolveEditor(env: Readonly<Record<string, string | undefined>>): EditorCommand {
	const raw = env.VISUAL?.trim() ? env.VISUAL : env.EDITOR?.trim() ? env.EDITOR : undefined;
	if (!raw) throw new EditorError(MISSING_EDITOR);
	return parseEditorCommand(raw);
}

function launchEditor(editor: EditorCommand, filePath: string) {
	const result = spawnSync(editor.command, [...editor.args, filePath], {
		stdio: 'inherit',
		shell: false,
	});
	if (result.error) throw new EditorError(LAUNCH_FAILED);
	if (result.signal || result.status !== 0) throw new EditorError(EDITOR_ABORTED);
}

function invokeEditor(options: EditOptions, parsed: EditorCommand | undefined, filePath: string) {
	if (options.editor) {
		try {
			options.editor(filePath);
		} catch {
			throw new EditorError(EDITOR_ABORTED);
		}
		return;
	}
	if (!parsed) throw new EditorError(MISSING_EDITOR);
	launchEditor(parsed, filePath);
}

function readEditedFile(filePath: string): Buffer {
	const stats = lstatSync(filePath, { bigint: true, throwIfNoEntry: false });
	if (!stats?.isFile()) throw new EditorError(MISSING_EDITED_FILE);
	if (stats.size > MAX_REGISTRY_BYTES) throw new RegistryError('oversized');
	return readFileSync(filePath);
}

/** Stage a private copy for $EDITOR, validate on exit 0 and publish atomically. */
export function runEdit(options: EditOptions = {}): Output {
	try {
		const interactive =
			options.interactive ??
			(options.editor ? true : Boolean(process.stdin.isTTY && process.stdout.isTTY));
		if (!interactive) throw new EditorError(INTERACTIVE_REQUIRED);
		const parsed = options.editor ? undefined : resolveEditor(options.env ?? process.env);
		const directory = options.directory ?? registryDirectory();
		const previous = readRegistry(directory);
		const staged = encodeRegistry(previous, directory);
		const tempDir = mkdtempSync(join(tmpdir(), 'lore-edit-'));
		try {
			chmodSync(tempDir, PRIVATE_DIRECTORY);
			const tempFile = join(tempDir, 'projects.json');
			writeFileSync(tempFile, staged, { mode: PRIVATE_FILE, flag: 'wx' });
			chmodSync(tempFile, PRIVATE_FILE);
			invokeEditor(options, parsed, tempFile);
			const changed = applyRegistryEdit(directory, previous, readEditedFile(tempFile));
			return {
				code: 0,
				stdout: changed ? 'Registry updated.\n' : 'Registry unchanged.\n',
				stderr: '',
			};
		} finally {
			rmSync(tempDir, { recursive: true, force: true });
		}
	} catch (error) {
		if (error instanceof EditorError) {
			return { code: 1, stdout: '', stderr: `${error.message}\n` };
		}
		return { code: 1, stdout: '', stderr: `${registryFailure(error).message}\n` };
	}
}
