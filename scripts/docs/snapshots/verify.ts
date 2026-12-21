import { join } from 'node:path';
import { entries, localPath, readBytes } from './files.ts';
import {
	identity,
	inventory,
	MANIFEST,
	MAX_METADATA_BYTES,
	parseMetadata,
	PAYLOAD,
	sha256,
	type Snapshot,
	type WritePayload,
} from './manifest.ts';

/** Read only the identity and digest for planning. The payload still needs verification. */
export function snapshotHeader(directory: string): Snapshot {
	const root = localPath(directory);
	const names = entries(root, 2);
	if (!names.includes(MANIFEST) || !names.includes(PAYLOAD)) {
		throw new Error('Expected a snapshot manifest and site directory.');
	}
	const bytes = readBytes(join(root, MANIFEST), MAX_METADATA_BYTES);
	return { ...identity(parseMetadata(bytes)), sha256: sha256(bytes) };
}

/** Rebuild the complete manifest from disk. Only stage into disposable output until this returns. */
export function verifySnapshot(
	directory: string,
	expectedDigest?: string,
	write?: WritePayload,
): Snapshot {
	const root = localPath(directory);
	const header = snapshotHeader(root);
	if (expectedDigest !== undefined && header.sha256 !== expectedDigest) {
		throw new Error('Unexpected snapshot manifest digest.');
	}
	const actual = inventory(join(root, PAYLOAD), header, write);
	if (sha256(actual) !== header.sha256) throw new Error('Snapshot inventory mismatch.');
	return header;
}
