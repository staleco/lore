import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { isRecord } from '../../src/mcp/arguments.ts';
import { onlyServer, openCodeContext } from './openCodeContext.ts';

function callable(value: unknown): value is (...args: unknown[]) => unknown {
	return typeof value === 'function';
}

// Stand in for the client SDK in a disposable Node process. No plugin search or live client.
const [file, ...locations] = process.argv.slice(2);
if (!file || !locations.length || locations.length > 5)
	throw new Error('Expected a synthetic adapter and locations.');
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
const setup = adapter.default.setup;
const instances = await Promise.all(
	locations.map(async (directory) => {
		const { context, servers, tools } = openCodeContext(directory);
		const dispose: unknown = await setup(context);
		if (Boolean(servers.size) !== Boolean(tools())) throw new Error('Missing tool protection.');
		return { servers, dispose, tools };
	}),
);
const launches = instances.map(({ servers }) => (servers.size ? onlyServer(servers) : null));
for (const { servers, dispose, tools } of instances) {
	if (callable(dispose)) await dispose();
	if (servers.size || tools()) throw new Error('Plugin did not dispose its registration.');
}
process.stdout.write(`${JSON.stringify(locations.length === 1 ? launches[0] : launches)}\n`);
