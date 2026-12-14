import { randomUUID } from 'node:crypto';
import {
	fchmodSync,
	fstatSync,
	fsyncSync,
	linkSync,
	mkdirSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
	type BigIntStats,
} from 'node:fs';
import { join } from 'node:path';
import { hasCode } from '../../registry/errors.ts';
import { inspect, PRIVATE_FILE, sameFile } from '../../registry/location.ts';
import { withExclusiveFile } from '../../registry/lock.ts';
import { publish } from '../../registry/publication.ts';
import { checkDirectories, conflict, type Layout } from './layout.ts';
import { matches, receiptBytes, unchanged, type Installed } from './ownership.ts';

function removeEmpty(layout: Layout, parent: BigIntStats) {
	checkDirectories(layout, parent);
	try {
		rmdirSync(layout.plugins);
	} catch (error) {
		// A plugin added later belongs to the developer, as does its containing directory.
		if (!hasCode(error, 'ENOTEMPTY') && !hasCode(error, 'EEXIST')) throw error;
	}
}

/** A hidden, non-plugin filename keeps partially written code out of discovery. */
function stage(layout: Layout, parent: BigIntStats, created: boolean, check: () => void) {
	const temp = join(layout.plugins, `.lore-${randomUUID()}.tmp`);
	withExclusiveFile(temp, 'conflict', (fd, original) => {
		writeFileSync(fd, layout.bytes);
		fchmodSync(fd, PRIVATE_FILE);
		fsyncSync(fd);
		const staged = fstatSync(fd, { bigint: true });
		if (!sameFile(original, staged) || !matches(temp, staged, layout.bytes)) conflict();
		const proof = receiptBytes(staged, parent, created);
		publish({ ...layout.location, file: layout.receipt }, proof, undefined, check);
		const receipt = inspect(layout.receipt);
		if (!receipt || !matches(layout.receipt, receipt, proof)) conflict();
		try {
			check();
			checkDirectories(layout, parent);
			unchanged(layout.receipt, receipt);
			unchanged(temp, staged);
			linkSync(temp, layout.file);
		} catch (error) {
			unchanged(layout.receipt, receipt);
			unlinkSync(layout.receipt);
			throw error;
		}
	});
}

export function publishAdapter(
	layout: Layout,
	previous: BigIntStats | undefined,
	check: () => void,
) {
	check();
	checkDirectories(layout, previous);
	if (!previous) mkdirSync(layout.plugins, { mode: 0o700 });
	const parent = checkDirectories(layout, previous);
	if (!parent) conflict();
	try {
		stage(layout, parent, !previous, check);
	} catch (error) {
		if (!previous) removeEmpty(layout, parent);
		throw error;
	}
}

/** Remove only a complete, owned pair. Never restore a snapshot over newer client settings. */
export function restoreAdapter(layout: Layout, state: Installed, check: () => void) {
	check();
	checkDirectories(layout, state.parent);
	unchanged(layout.receipt, state.receipt);
	unchanged(layout.file, state.file);
	unlinkSync(layout.file);
	check();
	unchanged(layout.receipt, state.receipt);
	unlinkSync(layout.receipt);
	if (state.created) removeEmpty(layout, state.parent);
}
