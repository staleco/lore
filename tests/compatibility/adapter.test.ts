import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { changeAdapter } from '../../src/clients/opencode/installation.ts';
import { MCP_ENTRYPOINT } from '../../src/diagnostics/installation.ts';
import { syntheticAdapter } from '../helpers/syntheticClient.ts';

const HOST = join(import.meta.dirname, '../helpers/adapterHost.ts');

it('loads the published entrypoint with a synthetic V2 host from an unrelated directory', async () => {
	const { directory, home, plugin, nested, config, tree } = syntheticAdapter();
	changeAdapter(directory, 'install', true);
	async function load(location: string) {
		const { stdout, stderr } = await promisify(execFile)(
			process.execPath,
			[HOST, plugin, location],
			{
				cwd: tree,
				env: { HOME: home, XDG_CONFIG_HOME: config },
				timeout: 10_000,
				killSignal: 'SIGKILL',
				maxBuffer: 32 * 1024,
			},
		);
		expect(stderr).toBe('');
		return JSON.parse(stdout) as unknown;
	}
	expect(await load(nested)).toEqual({
		type: 'local',
		command: [process.execPath, MCP_ENTRYPOINT, '--workspace', nested, '--read-only'],
		protocol: 'legacy',
		pool: false,
		environment: { XDG_CONFIG_HOME: config },
	});
	expect(await load(home)).toBeNull();
}, 25_000);
