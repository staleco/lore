export const SERVER_NAME = 'lore';

/** Capture Node at installation: the plugin host's executable need not be Node. */
export interface LaunchPaths {
	readonly node: string;
	readonly server: string;
	readonly config: string;
}

export function localLaunch(paths: LaunchPaths, workspace: string) {
	return {
		type: 'local',
		command: [paths.node, paths.server, '--workspace', workspace, '--read-only'],
		environment: { XDG_CONFIG_HOME: paths.config },
		protocol: 'legacy',
		pool: false,
	} as const;
}
