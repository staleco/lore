#!/usr/bin/env node
import { bindServer, StartupError } from './startup.ts';
import { serveStdio } from './transport.ts';

// Entrypoint only: startup must succeed before stdin is consumed or stdout is touched.
try {
	const context = bindServer(process.argv.slice(2));
	await serveStdio(context, process.stdin, process.stdout);
} catch (error) {
	const message = error instanceof StartupError ? error.message : 'Stdio transport failed.';
	process.stderr.write(`[lore] ${message}\n`);
	process.exitCode = 1;
}
