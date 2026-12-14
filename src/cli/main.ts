#!/usr/bin/env node
import { run } from './run.ts';

const controller = new AbortController();
const interrupt = () => controller.abort();
process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);
try {
	const result = await run(process.argv.slice(2), process.stdin, controller.signal);
	if (result.stdout) process.stdout.write(result.stdout);
	if (result.stderr) process.stderr.write(result.stderr);
	process.exitCode = result.code;
} finally {
	process.off('SIGINT', interrupt);
	process.off('SIGTERM', interrupt);
}
