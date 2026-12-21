import { freshOutput, localPath, writeNew } from './files.ts';
import {
	identity,
	inventory,
	MANIFEST,
	PAYLOAD,
	sha256,
	type Snapshot,
	type SnapshotIdentity,
} from './manifest.ts';

interface CreateOptions extends SnapshotIdentity {
	readonly dist: string;
	readonly output: string;
}

/** Capture a previously built and smoke-tested dist tree without modifying it. */
export function createSnapshot(options: CreateOptions): Snapshot {
	const info = identity(options);
	const dist = localPath(options.dist);
	return freshOutput(options.output, [dist], (root) => {
		const manifest = inventory(dist, info, (path, bytes) => {
			writeNew(root, `${PAYLOAD}/${path}`, bytes);
		});
		writeNew(root, MANIFEST, manifest);
		return { ...info, sha256: sha256(manifest) };
	});
}
