/** Only developer-supplied CLI arguments can authorize a new read-only process. */
export interface ProbeBinding {
	readonly policyPath: string;
	readonly docsRoot?: string;
}

export interface ClientTarget {
	readonly platform: 'opencode';
	readonly file?: string;
	readonly server?: string;
	readonly stdin: boolean;
}

export interface DiagnosticTarget {
	readonly binding?: ProbeBinding;
	readonly client?: ClientTarget;
}

export type AccessMode = 'read-only' | 'read-write';
export type RegistrationState =
	'configured' | 'disabled' | 'missing' | 'invalid' | 'unknown' | 'ambiguous';
export type ConnectionState = 'connected' | 'disconnected' | 'unknown';

/** Safe facts only: no paths, registration names, configuration or protocol messages. */
export interface ClientEvidence {
	readonly scope: 'global' | 'explicit file';
	readonly globalFile?: 'opencode.json' | 'opencode.jsonc';
	readonly registration: RegistrationState;
	readonly mode?: AccessMode;
	readonly binding: 'different arguments' | 'same arguments' | 'unknown';
	readonly connection: ConnectionState;
	readonly snapshot: 'not supplied' | 'invalid' | 'supplied';
}

export type ProbeIssue =
	| 'launch'
	| 'timeout'
	| 'interrupted'
	| 'oversize'
	| 'protocol'
	| 'identity'
	| 'catalog'
	| 'preview'
	| 'description'
	| 'access'
	| 'exit';

export interface ProbeEvidence {
	readonly state: 'untested' | 'available' | 'failed' | 'timed out';
	readonly issue?: ProbeIssue;
	readonly version?: string;
	readonly protocol?: string;
	readonly mode?: AccessMode;
	readonly tools?: number;
}

export type BindingState =
	| 'unspecified'
	| 'verified'
	| 'missing policy'
	| 'oversized policy'
	| 'invalid policy'
	| 'conflicting root'
	| 'unavailable root';

export interface Installation {
	readonly runtime: string;
	readonly compatible: boolean;
	readonly entrypoint: boolean;
}

export interface Report {
	readonly installation: Installation;
	readonly binding: BindingState;
	readonly client?: ClientEvidence;
	readonly probe: ProbeEvidence;
	readonly agreement: 'matching' | 'mismatched' | 'unknown';
}
