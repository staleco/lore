import { local } from './conversations.ts';
import { activationName, localLaunch, reservedName, type LaunchPaths } from './launch.ts';
import { sessionTools, type Registration, type SessionHost } from './session.ts';
import { verifiedWorkspace } from './workspace.ts';

interface ServerEditor {
	list(): readonly [string, unknown][];
	set(name: string, config: ReturnType<typeof localLaunch>): void;
}

/** Only the documented V2 server plugin surface used by Lore. The host owns the SDK. */
interface PluginContext extends SessionHost {
	readonly app: { readonly version: string };
	readonly mcp: {
		transform(edit: (editor: ServerEditor) => void): Promise<Registration>;
	};
}

function compatible(ctx: PluginContext) {
	return (
		/^2\.\d+\.\d+$/.test(ctx?.app?.version) &&
		typeof ctx.mcp?.transform === 'function' &&
		typeof ctx.tool?.transform === 'function' &&
		typeof ctx.event?.subscribe === 'function' &&
		typeof ctx.session?.get === 'function' &&
		typeof ctx.session?.hook === 'function' &&
		typeof ctx.permission?.hook === 'function' &&
		typeof ctx.permission?.assert === 'function'
	);
}

function lifecycle(revoke: () => void) {
	const registrations: Registration[] = [];
	async function dispose() {
		revoke();
		let failed = false;
		for (const registration of registrations.splice(0).reverse()) {
			try {
				await registration.dispose();
			} catch {
				failed = true;
			}
		}
		if (failed) throw new Error('Lore cleanup failed.');
	}
	return { registrations, dispose };
}

async function activate(
	ctx: PluginContext,
	launch: ReturnType<typeof localLaunch>,
	directory: string,
) {
	const name = activationName();
	const scope = sessionTools(ctx, directory, name);
	const { registrations, dispose } = lifecycle(scope.revoke);
	let published = false;
	function whenPublished<T>(hook: (value: T) => void) {
		return (value: T) => {
			if (published) hook(value);
		};
	}
	function register(editor: ServerEditor) {
		if (scope.signal.aborted) return;
		if (!local(ctx.location, directory)) return scope.revoke();
		if (typeof editor?.list !== 'function' || typeof editor.set !== 'function')
			return scope.revoke();
		if (editor.list().some(([key]) => reservedName(key))) return scope.revoke();
		editor.set(name, structuredClone(launch));
		published = true;
	}
	try {
		registrations.push(await ctx.permission.hook('evaluate', whenPublished(scope.evaluate)));
		for (const hook of ['context', 'generate', 'compaction'] as const)
			registrations.push(await ctx.session.hook(hook, whenPublished(scope.filter)));
		registrations.push(await ctx.tool.transform(whenPublished(scope.edit)));
		registrations.push(await ctx.mcp.transform(register));
	} catch {
		await dispose();
		throw new Error('Lore registration failed.');
	}
	return dispose;
}

export function openCodePlugin(paths: LaunchPaths) {
	return {
		id: 'stale-co.lore',
		async setup(ctx: PluginContext) {
			if (!compatible(ctx)) return;
			const binding = verifiedWorkspace(ctx.location, paths.config);
			if (!binding) return;
			// Transform replay must never select a new binding for this registration.
			const { directory, expected } = binding;
			return activate(ctx, localLaunch(paths, directory, expected), directory);
		},
	};
}
