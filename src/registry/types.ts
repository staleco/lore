import type { PolicyBinding } from '../projects/verifyBinding.ts';

export const SCHEMA_VERSION = 1;
export const MAX_REGISTRY_BYTES = 1024 * 1024;

export interface Project extends Required<PolicyBinding> {
	readonly id: string;
	readonly readOnly: boolean;
}

export interface Repository {
	readonly path: string;
	readonly projectId: string;
}

export type DiscoveryMode = 'explicit' | 'assisted';

/** The registry contains references and developer preferences, never policy contents. */
export interface Registry {
	readonly schemaVersion: typeof SCHEMA_VERSION;
	/** Opt-in CLI discovery preference. Workspace access still requires an explicit link. */
	readonly discovery?: DiscoveryMode;
	readonly projects: readonly Project[];
	readonly repositories: readonly Repository[];
}
