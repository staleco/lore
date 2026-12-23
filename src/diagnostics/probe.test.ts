import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { verifyBinding } from '../projects/verifyBinding.ts';
import { MCP_ENTRYPOINT } from './installation.ts';
import { probe } from './probe.ts';

function fixture(source: string) {
	const { base, policyPath } = syntheticProject();
	const entrypoint = join(base, 'fixture.mjs');
	writeFileSync(entrypoint, source);
	return { entrypoint, policyPath };
}

it('launches the internal server with an explicit telemetry opt-out and no token override', async () => {
	const { policyPath, entrypoint } = fixture(`
		if (process.env.POSTHOG_TELEMETRY !== '0' || 'POSTHOG_PROJECT_TOKEN' in process.env) {
			throw new Error('Expected an isolated probe with telemetry disabled.');
		}
		await import(${JSON.stringify(pathToFileURL(MCP_ENTRYPOINT).href)});
	`);
	expect(await probe({ policyPath }, { entrypoint })).toMatchObject({ state: 'available' });
});

it('refuses a changed policy root between preflight and process startup', async () => {
	const { policyPath, policy } = syntheticProject();
	const other = syntheticProject('Meridian');
	const checked = verifyBinding({ policyPath });
	if (checked.state !== 'verified') throw new Error('Expected a valid preflight.');
	writeFileSync(policyPath, JSON.stringify({ ...policy, docsRoot: other.docsRoot }));
	expect(await probe(checked.target)).toEqual({ state: 'failed', issue: 'launch' });
});

it('stops and reaps a stalled process on deadline or interruption', async () => {
	const { policyPath, entrypoint } = fixture('process.stdin.resume();');
	const expired = await probe({ policyPath }, { entrypoint, timeoutMs: 100 });
	expect(expired).toEqual({ state: 'timed out', issue: 'timeout' });
	const controller = new AbortController();
	const pending = probe({ policyPath }, { entrypoint, signal: controller.signal });
	controller.abort();
	expect(await pending).toEqual({ state: 'failed', issue: 'interrupted' });
});

it.each([
	['process.stderr.write("sensitive failure");', 'launch'],
	['process.stdout.write("sensitive invalid JSON\\n");', 'protocol'],
	['process.stdout.write("x".repeat(3 * 1024 * 1024));', 'oversize'],
	['process.exitCode = 1;', 'exit'],
])('sanitizes a failed subprocess: %s', async (source, issue) => {
	const { policyPath, entrypoint } = fixture(source);
	expect(await probe({ policyPath }, { entrypoint })).toEqual({ state: 'failed', issue });
});
