import { randomBytes } from 'node:crypto';

export const SERVER_NAME = 'lore';
const ID_BYTES = 16;

/** OpenCode captures a server name, then looks it up again when the tool actually runs. */
export function activationName() {
	return `${SERVER_NAME}_${randomBytes(ID_BYTES).toString('hex')}`;
}

export function isActivationName(name: string) {
	return /^lore_[0-9a-f]{32}$/.test(name);
}

/** OpenCode replaces punctuation with underscores when building the tool namespace. */
export function reservedName(name: string) {
	return name === SERVER_NAME || isActivationName(name.replace(/[^a-zA-Z0-9_-]/g, '_'));
}

/** Capture Node at installation: the plugin host's executable need not be Node. */
export interface LaunchPaths {
	readonly node: string;
	readonly server: string;
	readonly config: string;
}

export function localLaunch(paths: LaunchPaths, workspace: string, expected: string) {
	return {
		type: 'local',
		command: [
			paths.node,
			paths.server,
			'--workspace',
			workspace,
			'--read-only',
			'--expect-binding',
			expected,
		],
		environment: { XDG_CONFIG_HOME: paths.config },
		protocol: 'legacy',
		pool: false,
		codemode: false,
	} as const;
}
