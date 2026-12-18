import { RegistryError } from './errors.ts';
import { readRegistry, updateRegistry } from './storage.ts';
import type { DiscoveryMode } from './types.ts';

export function validDiscoveryMode(value: unknown): value is DiscoveryMode {
	return value === 'explicit' || value === 'assisted';
}

/** Return the effective discovery preference; legacy registries without the field default to explicit. */
export function getDiscoveryMode(directory: string): DiscoveryMode {
	return readRegistry(directory).discovery ?? 'explicit';
}

/** Update the opt-in discovery preference atomically without altering projects or repository links. */
export function setDiscoveryMode(directory: string, mode: DiscoveryMode): boolean {
	if (!validDiscoveryMode(mode)) throw new RegistryError('invalid');
	return updateRegistry(directory, (registry) => {
		if (registry.discovery === mode) return registry;
		return { ...registry, discovery: mode };
	});
}
