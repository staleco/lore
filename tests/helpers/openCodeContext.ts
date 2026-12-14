import type { localLaunch } from '../../src/clients/opencode/launch.ts';
import type { openCodePlugin } from '../../src/clients/opencode/plugin.ts';

type Context = Parameters<ReturnType<typeof openCodePlugin>['setup']>[0];

/** One in-memory editor per location. It never starts commands or loads client settings. */
export function openCodeContext(directory: string, existing?: unknown) {
	const servers = new Map<string, ReturnType<typeof localLaunch>>();
	const context: Context = {
		app: { version: '2.0.0' },
		location: { directory },
		mcp: {
			transform(edit) {
				edit({
					get: (name) => servers.get(name) ?? existing,
					set: (name, value) => {
						servers.set(name, value);
					},
				});
				return Promise.resolve({ dispose: () => Promise.resolve(servers.clear()) });
			},
		},
	};
	return { context, servers };
}
