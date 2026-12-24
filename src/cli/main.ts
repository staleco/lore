#!/usr/bin/env node
import { createTelemetry } from '../telemetry/telemetry.ts';
import { run } from './run.ts';
import { managesTelemetry } from './telemetry.ts';
import { formatCliStderr, formatCliStdout, supportsColor } from './theme.ts';

const controller = new AbortController();
const argv = process.argv.slice(2);
const telemetry = managesTelemetry(argv) ? undefined : createTelemetry(process.env);
const interrupt = () => controller.abort();
process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);
try {
	const result = await run(argv, process.stdin, controller.signal, telemetry?.capture);
	const stdoutColor = supportsColor({ isTTY: process.stdout.isTTY });
	const stderrColor = supportsColor({ isTTY: process.stderr.isTTY });
	if (result.stdout) process.stdout.write(formatCliStdout(result.stdout, argv, stdoutColor));
	if (result.stderr) process.stderr.write(formatCliStderr(result.stderr, stderrColor));
	process.exitCode = result.code;
} finally {
	process.off('SIGINT', interrupt);
	process.off('SIGTERM', interrupt);
	await telemetry?.close();
}
