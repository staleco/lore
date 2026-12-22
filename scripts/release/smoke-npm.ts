import { SmokeFailure } from './npmSmoke/environment.ts';
import { smokeNpm } from './npmSmoke/runner.ts';

if (process.argv.length !== 2) {
	process.stderr.write('Usage: pnpm smoke:npm\n');
	process.exitCode = 2;
} else {
	try {
		smokeNpm((line) => process.stdout.write(`${line}\n`));
		process.stdout.write('Result: PASS\n');
	} catch (error) {
		const detail = error instanceof SmokeFailure ? error.message : 'Unexpected verification error.';
		process.stderr.write(`FAIL  ${detail}\nResult: FAIL\n`);
		process.exitCode = 1;
	}
}
