import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import root from '../../package.json' with { type: 'json' };
import { isRecord } from '../../src/mcp/arguments.ts';
import { isProjectToken } from '../../src/telemetry/config.ts';
import { readBytes, writeNew } from '../docs/snapshots/files.ts';

export const BIN = Object.freeze({ lore: 'src/cli/main.js', 'lore-mcp': 'src/mcp/server.js' });
const EXECUTABLES: readonly string[] = Object.values(BIN);
const MAX_FILES = 512;
const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_PACKAGE_BYTES = 8 * MAX_FILE_BYTES;
const NODE_SHEBANG = '#!/usr/bin/env node\n';
const RUNTIME_PATH = /^src\/(?:(?!(?:node_modules|tests?)\/)[\w-]+\/)*[\w-]+\.js$/;

export class PackagingError extends Error {}

/** GitHub Actions substitutes an empty string for a missing repository variable. */
export function releaseProjectToken(value: string | undefined) {
	if (value === undefined || value === '') return;
	if (!isProjectToken(value)) {
		throw new PackagingError('Invalid POSTHOG_PROJECT_TOKEN. Use a public phc_ project token.');
	}
	return value;
}

/** Select public fields explicitly. Do not copy workspace or release settings wholesale. */
export function packageManifest(token?: string) {
	const { name, version, license, description, engines } = root;
	if (!root.private || name !== '@staleco/lore' || !/^\d+\.\d+\.\d+$/.test(version)) {
		throw new Error('Check the private root manifest and version.');
	}
	const posthogProjectToken = releaseProjectToken(token);
	return {
		name,
		version,
		license,
		description,
		repository: { type: 'git', url: 'git+https://github.com/staleco/lore.git' },
		type: 'module',
		engines: { node: engines.node },
		os: ['darwin'],
		cpu: ['x64'],
		bin: BIN,
		...(posthogProjectToken && { posthogProjectToken }),
	};
}

/** Accept only the compiler's fresh runtime outputs, never its copy of the workspace manifest. */
function runtimeFiles(rootDir: string, compiled: string, listing: string) {
	const files = new Set<string>();
	for (const line of listing.trimEnd().split(/\r?\n/)) {
		if (!line.startsWith('TSFILE: ')) throw new Error('Unexpected compiler output.');
		const path = relative(compiled, line.slice('TSFILE: '.length));
		if (path === 'package.json') continue;
		if (!RUNTIME_PATH.test(path) || files.has(path) || files.size >= MAX_FILES) {
			throw new Error('Unexpected runtime output.');
		}
		const source = join(rootDir, path.replace(/\.js$/, '.ts'));
		const stat = lstatSync(source);
		if (!stat.isFile() || stat.nlink !== 1 || realpathSync(source) !== source) {
			throw new Error('Expected an unlinked runtime source file.');
		}
		files.add(path);
	}
	for (const bin of EXECUTABLES) {
		if (!files.has(bin)) throw new Error('Missing package executable.');
	}
	return files;
}

type Inventory = ReadonlyMap<string, number>;

interface Stage {
	readonly rootDir: string;
	readonly compiled: string;
	readonly stage: string;
	readonly listing: string;
}

/** Copy into a second, empty tree so npm never sees checkout or compiler metadata. */
export function stagePackage(
	{ rootDir, compiled, stage, listing }: Stage,
	posthogProjectToken?: string,
) {
	const manifest = packageManifest(posthogProjectToken);
	const inventory = new Map<string, number>();
	let remaining = MAX_PACKAGE_BYTES;
	function add(path: string, bytes: Buffer) {
		remaining -= bytes.length;
		if (remaining < 0 || !bytes.length) throw new Error('Invalid package payload size.');
		const executable = EXECUTABLES.includes(path);
		if (executable && !bytes.subarray(0, NODE_SHEBANG.length).equals(Buffer.from(NODE_SHEBANG))) {
			throw new Error('Expected an executable Node entrypoint.');
		}
		writeNew(stage, path, bytes);
		chmodSync(join(stage, path), executable ? 0o755 : 0o644);
		inventory.set(path, bytes.length);
	}
	for (const path of runtimeFiles(rootDir, compiled, listing)) {
		add(path, readBytes(join(compiled, path), MAX_FILE_BYTES));
	}
	add('package.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
	add('README.md', readBytes(join(rootDir, 'scripts/release/npm-readme.md'), MAX_FILE_BYTES));
	for (const name of ['LICENSE', 'NOTICE'])
		add(name, readBytes(join(rootDir, name), MAX_FILE_BYTES));
	return inventory;
}

function checkInventory(files: unknown, inventory: Inventory) {
	if (!Array.isArray(files) || files.length !== inventory.size) {
		throw new Error('Unexpected archive file count.');
	}
	const pending = new Map(inventory);
	for (const file of files) {
		if (!isRecord(file) || typeof file.path !== 'string' || !pending.has(file.path)) {
			throw new Error('Unexpected or duplicate archive entry.');
		}
		const mode = EXECUTABLES.includes(file.path) ? 0o755 : 0o644;
		if (file.size !== pending.get(file.path) || file.mode !== mode) {
			throw new Error('Unexpected archive size or permissions.');
		}
		pending.delete(file.path);
	}
}

export function packageFilename(version: string) {
	const { name } = packageManifest();
	if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid expected version.');
	return `${name.slice(1).replace('/', '-')}-${version}.tgz`;
}

export function packageIntegrity(bytes: Buffer) {
	return `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
}

/** npm pack reports entries read back from the tarball. Bind that report to the bytes on disk. */
export function verifyPackage(
	directory: string,
	report: unknown,
	inventory: Inventory,
	version = root.version,
) {
	const filename = packageFilename(version);
	if (!Array.isArray(report) || report.length !== 1 || !isRecord(report[0])) {
		throw new Error('Expected one npm pack result.');
	}
	const result = report[0];
	if (
		result.name !== root.name ||
		result.version !== version ||
		result.filename !== filename ||
		result.entryCount !== inventory.size ||
		!Array.isArray(result.bundled) ||
		result.bundled.length !== 0
	) {
		throw new Error('Unexpected npm package identity or contents.');
	}
	checkInventory(result.files, inventory);
	const bytes = readBytes(join(directory, filename), MAX_PACKAGE_BYTES);
	const integrity = packageIntegrity(bytes);
	if (!bytes.length || result.size !== bytes.length || result.integrity !== integrity) {
		throw new Error('Archive integrity check failed.');
	}
	return { filename, bytes, integrity };
}
