#!/usr/bin/env node
import { createTelemetry } from '../telemetry/telemetry.ts';
import { bindServer, StartupError } from './startup.ts';
import { serveStdio } from './transport.ts';

// Entrypoint only: startup must succeed before stdin is consumed or stdout is touched.
try {
	const bound = bindServer(process.argv.slice(2));
	const telemetry = createTelemetry(process.env);
	const context = telemetry ? Object.freeze({ ...bound, capture: telemetry.capture }) : bound;
	try {
		await serveStdio(context, process.stdin, process.stdout);
	} finally {
		await telemetry?.close();
	}
} catch (error) {
	const message = error instanceof StartupError ? error.message : 'Stdio transport failed.';
	process.stderr.write(`[lore] ${message}\n`);
	process.exitCode = 1;
}
