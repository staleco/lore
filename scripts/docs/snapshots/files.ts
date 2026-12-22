import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	opendirSync,
	readSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

const MIB = 1024 * 1024;
export const MAX_FILE_BYTES = 16 * MIB;
export const MAX_SNAPSHOT_BYTES = 64 * MIB;
export const MAX_SITE_BYTES = 768 * MIB;
// Fit one complete deployment on Workers Free, including aliases and metadata.
export const MAX_SITE_FILES = 20_000;
export const MAX_ENTRIES = 2048;
export const MAX_FILES = 1024;
const MAX_DEPTH = 16;
const MAX_PATH = 240;
const ASSET = /\.(?:html|css|m?js|svg|png|jpe?g|webp|ico|gif|woff2?|txt|xml)$/;

function safeName(name: string): boolean {
	return /^[\w-][\w.-]*$/.test(name) && !name.endsWith('.');
}

/** Validate an archive inventory path before joining it to a private output root. */
export function payloadSegments(path: string): string[] {
	const parts = path.split('/');
	if (
		path.length > MAX_PATH ||
		parts.length > MAX_DEPTH ||
		!parts.every(safeName) ||
		!ASSET.test(path)
	) {
		throw new Error('Unsafe snapshot payload path.');
	}
	return parts;
}

/** Resolve caller paths once. macOS exposes its temporary directories through system aliases. */
export function localPath(input: string): string {
	if (!input || input.includes('\0')) throw new Error('Expected a local path.');
	const absolute = resolve(input);
	const path =
		process.platform === 'darwin' ? absolute.replace(/^\/(var|tmp)\//, '/private/$1/') : absolute;
	if (realpathSync(dirname(path)) !== dirname(path)) {
		throw new Error('Symlinked parent paths are not allowed.');
	}
	return path;
}

function checkDirectory(path: string): void {
	if (!lstatSync(path).isDirectory() || realpathSync(path) !== path) {
		throw new Error('Expected a directory without symlinks.');
	}
}

/** Bound directory enumeration itself, including empty directories and unexpected entries. */
export function entries(path: string, limit: number): string[] {
	checkDirectory(path);
	const dir = opendirSync(path);
	const names: string[] = [];
	try {
		for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
			if (names.length >= limit) throw new Error('Too many snapshot entries.');
			if (!safeName(entry.name)) throw new Error('Unsafe snapshot path.');
			names.push(entry.name);
		}
	} finally {
		dir.closeSync();
	}
	return names.sort();
}

/** Check the opened inode, then read at most its bounded size, even if the file grows. */
export function readBytes(path: string, limit: number): Buffer {
	const before = lstatSync(path);
	if (!before.isFile() || before.nlink !== 1 || realpathSync(path) !== path) {
		throw new Error('Expected a regular file without links.');
	}
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = fstatSync(fd);
		if (stat.dev !== before.dev || stat.ino !== before.ino || stat.nlink !== 1) {
			throw new Error('Snapshot file replaced while opening.');
		}
		if (stat.size > limit) throw new Error('Snapshot byte limit exceeded.');
		const bytes = Buffer.alloc(stat.size);
		let offset = 0;
		while (offset < bytes.length) {
			const count = readSync(fd, bytes, offset, bytes.length - offset, null);
			if (!count) throw new Error('Snapshot file truncated.');
			offset += count;
		}
		if (fstatSync(fd).ctimeMs !== stat.ctimeMs || realpathSync(path) !== path) {
			throw new Error('Snapshot file changed during read.');
		}
		return bytes;
	} finally {
		closeSync(fd);
	}
}

/** Discover payload paths on disk, never by following paths supplied in a manifest. */
export function payloadPaths(root: string): string[] {
	const files: string[] = [];
	let remaining = MAX_ENTRIES;
	function visit(directory: string, depth: number): void {
		if (depth > MAX_DEPTH) throw new Error('Snapshot directory nesting limit exceeded.');
		const names = entries(join(root, directory), remaining);
		remaining -= names.length;
		if (!names.length) throw new Error('Empty snapshot directory.');
		for (const name of names) {
			const path = directory ? `${directory}/${name}` : name;
			if (path.length > MAX_PATH) throw new Error('Snapshot path too long.');
			const stat = lstatSync(join(root, path));
			if (stat.isDirectory()) {
				visit(path, depth + 1);
				continue;
			}
			if (!stat.isFile() || !ASSET.test(path)) throw new Error('Unsupported snapshot entry.');
			if (files.length >= MAX_FILES) throw new Error('Too many snapshot files.');
			files.push(path);
		}
	}
	visit('', 1);
	return files.sort();
}

/** Publish only into a new private directory. The completion metadata is always written last. */
export function freshOutput<T>(
	output: string,
	inputs: readonly string[],
	write: (root: string) => T,
): T {
	const root = localPath(output);
	if (inputs.some((path) => root === path || root.startsWith(join(path, sep)))) {
		throw new Error('Output must be outside the input trees.');
	}
	mkdirSync(root, { mode: 0o700 });
	const owned = lstatSync(root);
	try {
		checkDirectory(root);
		return write(root);
	} catch (error) {
		const current = lstatSync(root, { throwIfNoEntry: false });
		if (current?.dev === owned.dev && current.ino === owned.ino) {
			rmSync(root, { recursive: true });
		}
		throw error;
	}
}

/** Create an exclusive file under a private output root, refusing redirected parents. */
export function writeNew(root: string, relative: string, bytes: Buffer): void {
	const segments = relative.split('/');
	if (!segments.every(safeName)) {
		throw new Error('Invalid output path.');
	}
	let parent = root;
	checkDirectory(parent);
	for (const name of segments.slice(0, -1)) {
		parent = join(parent, name);
		if (!lstatSync(parent, { throwIfNoEntry: false })) mkdirSync(parent);
		checkDirectory(parent);
	}
	writeFileSync(join(root, relative), bytes, { flag: 'wx' });
}
