import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onTestFinished } from 'vitest';

const CLI = resolve(import.meta.dirname, '../../src/cli/main.ts');
const TIMEOUT_MS = 15_000;
const OUTPUT_BYTES = 32 * 1024;

interface Outcome {
	readonly code: number;
	readonly stdout: string;
	readonly stderr: string;
}

/** Exercise native TypeScript with isolated settings and no inherited client or Node options. */
export function cliProcess(home: string, args: string[], input = '') {
	const options = {
		cwd: tmpdir(),
		env: { HOME: home, XDG_CONFIG_HOME: join(home, '.config') },
		timeout: TIMEOUT_MS,
		maxBuffer: OUTPUT_BYTES,
		killSignal: 'SIGTERM' as const,
		encoding: 'utf8' as const,
	};
	return new Promise<Outcome>((resolve, reject) => {
		const child = execFile(process.execPath, [CLI, ...args], options, (error, stdout, stderr) => {
			if (error && (error.killed || typeof error.code !== 'number')) {
				reject(new Error('CLI did not exit normally.'));
				return;
			}
			resolve({ code: typeof error?.code === 'number' ? error.code : 0, stdout, stderr });
		});
		child.stdin?.on('error', reject);
		child.stdin?.end(input);
		onTestFinished(async () => {
			if (child.exitCode !== null || child.signalCode) return;
			await new Promise<void>((done) => {
				child.once('close', () => done());
				child.kill('SIGTERM');
			});
		});
	});
}
