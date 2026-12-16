import { isAbsolute } from 'node:path';
import type { ConnectionState } from '../../diagnostics/types.ts';
import { isRecord } from '../../mcp/arguments.ts';
import { isActivationName, reservedName } from './launch.ts';

function only(record: Record<string, unknown>, keys: string[]) {
	return Object.keys(record).every((key) => keys.includes(key));
}

function state(value: unknown): ConnectionState {
	if (!isRecord(value)) throw new Error('Invalid client status.');
	const { status } = value;
	if (status === 'failed' || status === 'needs_auth') {
		if (typeof value.error === 'string' && only(value, ['status', 'error'])) return 'disconnected';
	} else if (only(value, ['status'])) {
		if (status === 'connected') return 'connected';
		if (status === 'disabled') return 'disconnected';
		if (status === 'pending') return 'unknown';
	}
	throw new Error('Unrecognized client status.');
}

/** Check the V2 GET /api/mcp envelope. A name match describes the snapshot, never project identity. */
export function connection(value: unknown, name: string | undefined): ConnectionState {
	if (
		!isRecord(value) ||
		!only(value, ['location', 'data']) ||
		!isRecord(value.location) ||
		!only(value.location, ['directory']) ||
		typeof value.location.directory !== 'string' ||
		!isAbsolute(value.location.directory) ||
		!Array.isArray(value.data)
	)
		throw new Error('Invalid client snapshot.');
	const names = new Set<string>();
	let result: ConnectionState = 'unknown';
	for (const entry of value.data as unknown[]) {
		if (
			!isRecord(entry) ||
			!only(entry, ['name', 'status', 'title', 'integrationID']) ||
			typeof entry.name !== 'string' ||
			!entry.name ||
			names.has(entry.name) ||
			('title' in entry && typeof entry.title !== 'string') ||
			('integrationID' in entry && typeof entry.integrationID !== 'string')
		) {
			throw new Error('Ambiguous client snapshot.');
		}
		names.add(entry.name);
		const observed = state(entry.status);
		if (entry.name === name) result = observed;
	}
	if (name && isActivationName(name)) {
		for (const key of names) if (key !== name && reservedName(key)) return 'unknown';
	}
	return result;
}
