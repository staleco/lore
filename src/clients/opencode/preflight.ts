import { join } from 'node:path';
import { installation } from '../../diagnostics/installation.ts';
import { isRecord } from '../../mcp/arguments.ts';
import { inspect, owned } from '../../registry/location.ts';
import { PLUGIN_MODULE } from './artifact.ts';
import { configuration } from './configuration.ts';
import { AdapterError, conflict, type Layout } from './layout.ts';
import { unchanged } from './ownership.ts';
import { registration } from './registration.ts';

function checkSettings(path: string) {
	const result = configuration(path);
	if (result.state !== 'found' || !isRecord(result.value))
		throw new AdapterError('Check the OpenCode V2 settings file and JSONC syntax.');
	const { plugins, mcp } = result.value;
	if (plugins !== undefined && !Array.isArray(plugins))
		throw new AdapterError('Check the OpenCode V2 plugins array.');
	if (isRecord(mcp) && Object.keys(mcp).some((key) => key !== 'servers' && key !== 'timeout'))
		throw new AdapterError('Expected V2 mcp.servers settings.');
	if (registration(result.value).registration !== 'missing')
		throw new AdapterError('Existing or ambiguous MCP registration. Review OpenCode settings.');
}

/** Snapshot the two possible global files. No configuration layer is merged or executed. */
export function preflight(layout: Layout) {
	const local = installation();
	if (!local.compatible || !local.entrypoint || !inspect(PLUGIN_MODULE)?.isFile())
		throw new AdapterError('Check Node.js 24 and the Lore checkout.');
	const files = ['opencode.json', 'opencode.jsonc'].map((name) => {
		const path = join(layout.client, name);
		const stats = inspect(path);
		if (stats && (!stats.isFile() || !owned(stats) || stats.nlink !== 1n || stats.mode & 0o022n))
			throw new AdapterError('Check OpenCode settings ownership, permissions and links.');
		return { path, stats };
	});
	const present = files.filter(({ stats }) => stats);
	if (present.length > 1) throw new AdapterError('Ambiguous global OpenCode settings.');
	if (present[0]) checkSettings(present[0].path);
	function recheck() {
		for (const { path, stats } of files) {
			if (stats) unchanged(path, stats);
			else if (inspect(path)) conflict();
		}
		for (const name of ['lore', 'lore.js']) {
			if (inspect(join(layout.plugins, name))) conflict();
		}
	}
	recheck();
	return recheck;
}
