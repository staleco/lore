import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { DEFAULT_ENTRY_ROUTES } from '../siteSmoke/types.ts';
import { MAX_FILE_BYTES, MAX_SNAPSHOT_BYTES, payloadPaths, readBytes } from './files.ts';
import { siteBase, snapshotBase } from './versions.ts';

export const MANIFEST = 'snapshot.json';
export const PAYLOAD = 'site';
export const MAX_METADATA_BYTES = 512 * 1024;

export interface SnapshotIdentity {
	readonly version: string;
	readonly commit: string;
	readonly base: string;
}

export interface Snapshot extends SnapshotIdentity {
	readonly sha256: string;
}

export type WritePayload = (path: string, bytes: Buffer) => void;

export function sha256(bytes: Buffer): string {
	return createHash('sha256').update(bytes).digest('hex');
}

export function metadataBytes(value: unknown): Buffer {
	const bytes = Buffer.from(`${JSON.stringify(value)}\n`);
	if (bytes.length > MAX_METADATA_BYTES) throw new Error('Snapshot metadata too large.');
	return bytes;
}

export function parseMetadata(bytes: Buffer): Record<string, unknown> {
	const value: unknown = JSON.parse(bytes.toString('utf8'));
	if (!isRecord(value) || value.schema !== 1) throw new Error('Invalid snapshot metadata schema.');
	return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Extract only validated identity fields. A commit ID is a claim until checked by release CI. */
export function identity(value: unknown): SnapshotIdentity {
	if (!isRecord(value)) throw new Error('Invalid snapshot identity.');
	const { base, version, commit } = value;
	if (typeof base !== 'string' || siteBase(base) !== base || typeof version !== 'string') {
		throw new Error('Invalid snapshot base or version.');
	}
	snapshotBase(base, version);
	if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit) || /^0+$/.test(commit)) {
		throw new Error('Expected a full lowercase Git commit ID.');
	}
	return { version, commit, base };
}

function checkRequiredPages(paths: readonly string[]): void {
	const required = DEFAULT_ENTRY_ROUTES.map((route) => `${route.slice(1)}index.html`);
	if (![...required, 'site.js'].every((file) => paths.includes(file))) {
		throw new Error('Missing required documentation page or site.js.');
	}
}

/** Hash and optionally stage the same bytes in one pass, in canonical path order. */
export function inventory(root: string, snapshot: SnapshotIdentity, write?: WritePayload): Buffer {
	const { version, commit, base } = identity(snapshot);
	const script = `<script src="${snapshotBase(base, version)}/site.js"`;
	const paths = payloadPaths(root);
	checkRequiredPages(paths);
	let remaining = MAX_SNAPSHOT_BYTES;
	const files = paths.map((path) => {
		const bytes = readBytes(join(root, path), Math.min(MAX_FILE_BYTES, remaining));
		remaining -= bytes.length;
		if (path === 'site.js' && !bytes.length) throw new Error('Empty site.js.');
		if (path.endsWith('.html') && !bytes.includes(script)) {
			throw new Error('HTML does not match the versioned documentation mount.');
		}
		write?.(path, bytes);
		return { path, bytes: bytes.length, sha256: sha256(bytes) };
	});
	return metadataBytes({ schema: 1, version, commit, base, files });
}
