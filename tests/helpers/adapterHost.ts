import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isRecord } from '../../src/mcp/arguments.ts';
import { openCodeContext } from './openCodeContext.ts';

function callable(value: unknown): value is (...args: unknown[]) => unknown {
	return typeof value === 'function';
}

// Stand in for the client SDK in a disposable Node process. No plugin search or live client.
const [file, directory] = process.argv.slice(2);
if (!file || !directory) throw new Error('Expected a synthetic adapter and location.');
const sdk = 'export const Plugin = { define(plugin) { return plugin; } };';
registerHooks({
	resolve(name, context, next) {
		if (name === '@opencode/plugin')
			return { url: `data:text/javascript,${encodeURIComponent(sdk)}`, shortCircuit: true };
		return next(name, context);
	},
});
const adapter: unknown = await import(pathToFileURL(file).href);
if (!isRecord(adapter) || !isRecord(adapter.default) || !callable(adapter.default.setup))
	throw new Error('Expected a V2 plugin definition.');
const { context, servers } = openCodeContext(directory);
const dispose: unknown = await adapter.default.setup(context);
process.stdout.write(JSON.stringify(servers.get('lore') ?? null));
if (callable(dispose)) await dispose();
if (servers.size) throw new Error('Plugin did not dispose its registration.');
