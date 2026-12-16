import assert from 'node:assert/strict';
import { lstatSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { matches, unchanged } from '../../../src/clients/opencode/ownership.ts';
import type { Fixtures } from './fixtures.ts';
import { STORAGE, storageReceipt } from './storageProbe.ts';

/** The fixed manifest bounds depth, entry count and total bytes. Never descend into new entries. */
export function verifyStorage({ tree, env }: Fixtures, receipt: Buffer) {
	const manifest = STORAGE.map(([name, value]) => ({
		path: join(env.HOME, name),
		bytes: Buffer.from(value),
	}));
	const paths = manifest.map((file) => file.path);
	tree.check(paths);
	const files = manifest.map(({ path, bytes }) => {
		tree.checkParent(dirname(path));
		const stats = lstatSync(path, { bigint: true });
		assert(stats.isFile() && stats.size === BigInt(bytes.length));
		return { path, stats, bytes };
	});
	const expected = storageReceipt(files.map((file) => file.stats));
	assert(receipt.equals(Buffer.from(expected)));
	for (const { path, stats, bytes } of files) assert(matches(path, stats, bytes));

	// Recheck the whole set before the first unlink, then each parent and version at use.
	return function removeStorage() {
		tree.check(paths);
		for (const { path, stats } of files) unchanged(path, stats);
		for (const { path, stats } of files) {
			tree.checkParent(dirname(path));
			unchanged(path, stats);
			unlinkSync(path);
		}
	};
}
