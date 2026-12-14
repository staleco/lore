import { fileURLToPath } from 'node:url';
import { MCP_ENTRYPOINT } from '../../diagnostics/installation.ts';
import { storedPath } from '../../registry/paths.ts';
import type { LaunchPaths } from './launch.ts';

const MODULE = new URL('./plugin.ts', import.meta.url);
export const PLUGIN_MODULE = fileURLToPath(MODULE);
export const PLUGIN_FILE = 'lore.ts';

/** Generate only the host-specific loader. No project, policy, secrets or client settings. */
export function pluginBytes(config: string) {
	const paths: LaunchPaths = { config, node: process.execPath, server: MCP_ENTRYPOINT };
	if (Object.values(paths).some((path) => !storedPath(path) || /\{(?:file|env):/.test(path)))
		throw new Error('Invalid launch paths.');
	return Buffer.from(
		[
			'// Managed by Lore. Use lore restore opencode before editing.',
			'import { Plugin } from "@opencode/plugin";',
			`import { openCodePlugin } from ${JSON.stringify(MODULE.href)};`,
			`export default Plugin.define(openCodePlugin(${JSON.stringify(paths)}));`,
			'',
		].join('\n'),
	);
}
