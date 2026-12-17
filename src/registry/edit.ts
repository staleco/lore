import { RegistryError } from './errors.ts';
import { updateRegistry } from './storage.ts';
import type { Registry } from './types.ts';
import { decodeRegistry, encodeRegistry } from './validation.ts';

/** Validate edited bytes, skip no-op rewrites and reject concurrent registry modifications. */
export function applyRegistryEdit(directory: string, previous: Registry, editedBytes: Buffer) {
	const next = decodeRegistry(editedBytes, directory);
	const before = encodeRegistry(previous, directory);
	const after = encodeRegistry(next, directory);
	if (after.equals(before)) return false;
	return updateRegistry(directory, (current) => {
		if (!encodeRegistry(current, directory).equals(before)) throw new RegistryError('conflict');
		return next;
	});
}
