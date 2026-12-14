import { localLaunch, SERVER_NAME, type LaunchPaths } from './launch.ts';
import { verifiedWorkspace, type LocalLocation } from './workspace.ts';

interface ServerEditor {
	get(name: string): unknown;
	set(name: string, config: ReturnType<typeof localLaunch>): void;
}

/** Only the documented V2 server plugin surface used by Lore. The host owns the SDK. */
interface PluginContext {
	readonly app: { readonly version: string };
	readonly location: LocalLocation;
	readonly mcp: {
		transform(edit: (editor: ServerEditor) => void): Promise<{ dispose(): Promise<void> }>;
	};
}

export function openCodePlugin(paths: LaunchPaths) {
	return {
		id: 'stale-co.lore',
		async setup(ctx: PluginContext) {
			if (!/^2\.\d+\.\d+$/.test(ctx?.app?.version) || typeof ctx.mcp?.transform !== 'function')
				return;
			const workspace = verifiedWorkspace(ctx.location, paths.config);
			if (!workspace) return;
			const registration = await ctx.mcp.transform((editor) => {
				if (typeof editor?.get !== 'function' || typeof editor.set !== 'function') return;
				if (editor.get(SERVER_NAME) !== undefined) return;
				editor.set(SERVER_NAME, localLaunch(paths, workspace));
			});
			return () => registration.dispose();
		},
	};
}
