import assert from 'node:assert/strict';
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	opendirSync,
	realpathSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
	type BigIntStats,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { matches, unchanged } from '../../../src/clients/opencode/ownership.ts';
import { inspect, owned, PRIVATE_FILE, sameFile } from '../../../src/registry/location.ts';
import { absolutePath } from '../../../src/registry/paths.ts';

const PRIVATE_DIR = 0o700;

function freshRoot() {
	assert(absolutePath(tmpdir()));
	const base = realpathSync.native(tmpdir());
	const parent = lstatSync(base, { bigint: true });
	assert(owned(parent) || parent.uid === 0n);
	assert(!(parent.mode & 0o022n) || parent.mode & 0o1000n);
	for (let path = base; path !== dirname(path); path = dirname(path)) {
		assert(!inspect(join(path, '.git')));
	}
	return mkdtempSync(join(base, 'lore-verification-'));
}

function checkDirectory(path: string, original: BigIntStats) {
	const current = lstatSync(path, { bigint: true });
	assert(current.isDirectory() && owned(current) && sameFile(original, current));
	assert.equal(current.birthtimeNs, original.birthtimeNs);
	assert.equal(current.mode & 0o7777n, BigInt(PRIVATE_DIR));
	assert.equal(realpathSync.native(path), path);
}

/** Only entries created here can be removed. Never adopt an unknown file during a scan. */
export class PrivateTree {
	readonly root = freshRoot();
	readonly #directories = new Map([[this.root, lstatSync(this.root, { bigint: true })]]);
	readonly #files = new Map<string, { stats: BigIntStats; bytes: Buffer }>();

	/** Revalidate an original directory before handling a separately verified probe file. */
	checkParent(path: string) {
		const original = this.#directories.get(path);
		assert(original);
		checkDirectory(path, original);
	}

	directory(parent: string, name: string) {
		this.checkParent(parent);
		const path = join(parent, name);
		assert.equal(dirname(path), parent);
		mkdirSync(path, { mode: PRIVATE_DIR });
		this.#directories.set(path, lstatSync(path, { bigint: true }));
		return path;
	}

	file(parent: string, name: string, content: string | Buffer) {
		this.checkParent(parent);
		const path = join(parent, name);
		assert.equal(dirname(path), parent);
		const bytes = Buffer.from(content);
		writeFileSync(path, bytes, { flag: 'wx', mode: PRIVATE_FILE });
		this.#files.set(path, { stats: lstatSync(path, { bigint: true }), bytes });
		return path;
	}

	/** Callers verify their own exact extra entries. Stop at the first unexpected name. */
	check(extras: readonly string[] = []) {
		for (const [path, original] of this.#directories) {
			checkDirectory(path, original);
			const directory = opendirSync(path);
			try {
				for (let entry = directory.readSync(); entry; entry = directory.readSync()) {
					const child = join(path, entry.name);
					assert(this.#directories.has(child) || this.#files.has(child) || extras.includes(child));
				}
			} finally {
				directory.closeSync();
			}
		}
		for (const [path, { stats, bytes }] of this.#files) {
			unchanged(path, stats);
			assert(matches(path, stats, bytes));
		}
	}

	remove() {
		this.check();
		for (const [path, { stats }] of this.#files) {
			this.checkParent(dirname(path));
			unchanged(path, stats);
			unlinkSync(path);
		}
		for (const [path, original] of [...this.#directories].reverse()) {
			checkDirectory(path, original);
			rmdirSync(path);
		}
	}
}

/** Child environment is constructed from scratch, including an unrelated working directory. */
export function environment(tree: PrivateTree) {
	const home = tree.directory(tree.root, 'home');
	const make = (name: string) => tree.directory(home, name);
	return Object.freeze({
		HOME: home,
		XDG_CONFIG_HOME: make('.config'),
		XDG_DATA_HOME: make('data'),
		XDG_STATE_HOME: make('state'),
		XDG_CACHE_HOME: make('cache'),
		XDG_RUNTIME_DIR: make('runtime'),
		TMPDIR: make('tmp'),
	});
}
