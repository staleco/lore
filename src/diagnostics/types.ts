import type { BindingProblem, PolicyBinding } from '../projects/verifyBinding.ts';
import type { RegistryProblem } from '../registry/errors.ts';

export type ProbeBinding = PolicyBinding;

export interface OpenCodeTarget {
	readonly platform: 'opencode';
	readonly file?: string;
	readonly server?: string;
	readonly stdin: boolean;
}

export interface CodexTarget {
	readonly platform: 'codex';
	readonly server?: string;
}

export interface ClaudeCodeTarget {
	readonly platform: 'claude-code';
	readonly file: string;
	readonly server?: string;
	readonly stdin: boolean;
}

interface FileTarget<Platform extends string> {
	readonly platform: Platform;
	readonly file: string;
	readonly server?: string;
}

export type AntigravityTarget = FileTarget<'antigravity'>;
export type CursorTarget = FileTarget<'cursor'>;
export type VSCodeTarget = FileTarget<'vscode'>;

export type ClientTarget =
	OpenCodeTarget | CodexTarget | ClaudeCodeTarget | AntigravityTarget | CursorTarget | VSCodeTarget;

export type DiagnosticTarget = { readonly client?: ClientTarget } & (
	| { readonly binding?: ProbeBinding; readonly project?: never; readonly workspace?: never }
	| { readonly project: string; readonly binding?: never; readonly workspace?: never }
	| { readonly workspace: string; readonly binding?: never; readonly project?: never }
);

export type AccessMode = 'read-only' | 'read-write';
export type RegistrationState =
	'configured' | 'disabled' | 'missing' | 'invalid' | 'unknown' | 'ambiguous';
export type ConnectionState = 'connected' | 'disconnected' | 'unknown';

/** Safe facts only: no paths, registration names, configuration or protocol messages. */
export interface RegistrationEvidence {
	readonly registration: RegistrationState;
	readonly mode?: AccessMode;
	readonly binding: 'different arguments' | 'same arguments' | 'unknown';
}

interface SnapshotEvidence extends RegistrationEvidence {
	readonly connection: ConnectionState;
	readonly snapshot: 'not supplied' | 'invalid' | 'supplied';
}

export interface OpenCodeEvidence extends SnapshotEvidence {
	readonly platform: 'opencode';
	readonly scope: 'global' | 'explicit file';
	readonly adapter?: {
		readonly state: 'installed' | 'absent' | 'conflict' | 'unknown';
		readonly restore: 'eligible' | 'unnecessary' | 'blocked' | 'unknown';
	};
	readonly dynamic?: boolean;
	readonly globalFile?: 'opencode.json' | 'opencode.jsonc';
}

export interface CodexEvidence extends RegistrationEvidence {
	readonly platform: 'codex';
	readonly scope: 'supplied JSON';
	readonly connection: 'unknown';
}

export interface ClaudeCodeEvidence extends SnapshotEvidence {
	readonly platform: 'claude-code';
	readonly scope: 'explicit file';
}

interface FileEvidence<Platform extends string> extends RegistrationEvidence {
	readonly platform: Platform;
	readonly scope: 'explicit file';
	readonly connection: 'unknown';
}

export type AntigravityEvidence = FileEvidence<'antigravity'>;
export type CursorEvidence = FileEvidence<'cursor'>;

export interface VSCodeEvidence extends FileEvidence<'vscode'> {
	readonly format: 'portable' | 'editor-managed' | 'unknown';
}

export type ClientEvidence =
	| OpenCodeEvidence
	| CodexEvidence
	| ClaudeCodeEvidence
	| AntigravityEvidence
	| CursorEvidence
	| VSCodeEvidence;

export interface Finding {
	readonly level: 'PASS' | 'WARN' | 'FAIL';
	readonly label: string;
	readonly advice?: string;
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

export type BindingState = 'unspecified' | 'verified' | 'unresolved project' | BindingProblem;

export type RegistryEvidence =
	| { readonly id: string; readonly state: 'verified'; readonly mode: AccessMode }
	| { readonly id?: string; readonly state: 'failed'; readonly problem: RegistryProblem };

export interface Installation {
	readonly runtime: string;
	readonly compatible: boolean;
	readonly entrypoint: boolean;
}

export interface Report {
	readonly installation: Installation;
	readonly binding: BindingState;
	readonly registry?: RegistryEvidence;
	readonly client?: ClientEvidence;
	readonly probe: ProbeEvidence;
	readonly agreement: 'matching' | 'mismatched' | 'unknown';
}
