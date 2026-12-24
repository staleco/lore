import { EventEmitter } from 'node:events';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { SERVER_INFO } from '../version.ts';
import { projectToken } from './config.ts';
import { createTelemetry } from './telemetry.ts';

const request = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({ request }));

const token = `phc_${'a'.repeat(44)}`;
const enabled = { POSTHOG_PROJECT_TOKEN: token };
function isolatedEnv() {
	const { home, config } = syntheticRegistry();
	return { ...enabled, HOME: home, XDG_CONFIG_HOME: config };
}

const session = {
	event: 'lore_mcp_session_started',
	interface: 'mcp',
	client: 'lore-tui',
} as const;

function mockRequest() {
	const req = Object.assign(new EventEmitter(), {
		destroy: vi.fn(),
		end: vi.fn<(body: string) => void>(),
	});
	request.mockReturnValueOnce(req);
	return req;
}

afterEach(() => {
	request.mockReset();
	vi.useRealTimers();
});

it('requires a valid project token and respects opt-outs before creating a collector', () => {
	for (const env of [
		{},
		{ POSTHOG_TELEMETRY: '1' },
		{ POSTHOG_TELEMETRY: '1', PUBLIC_POSTHOG_PROJECT_TOKEN: token },
		{ LORE_TELEMETRY: '1', LORE_POSTHOG_PROJECT_TOKEN: token },
		{ POSTHOG_TELEMETRY: '1', LORE_POSTHOG_PROJECT_TOKEN: token },
		{ ...enabled, POSTHOG_TELEMETRY: '0' },
		{ ...enabled, POSTHOG_TELEMETRY: '' },
		{ ...enabled, POSTHOG_TELEMETRY: 'true' },
		{ POSTHOG_PROJECT_TOKEN: token.replace('phc_', 'phx_') },
		{ ...enabled, DO_NOT_TRACK: '1' },
		{ ...enabled, POSTHOG_TELEMETRY: '1', DO_NOT_TRACK: '1' },
		{ ...enabled, POSTHOG_TELEMETRY: '1', VITEST: 'true' },
	]) {
		expect(createTelemetry(env)).toBeUndefined();
	}
	expect(request).not.toHaveBeenCalled();
});

it('uses a bundled destination by default and honors runtime overrides and opt-outs', () => {
	const installed = { posthogProjectToken: `phc_${'b'.repeat(44)}` };
	expect(projectToken({}, installed)).toBe(installed.posthogProjectToken);
	expect(projectToken({ POSTHOG_TELEMETRY: '1' }, installed)).toBe(installed.posthogProjectToken);
	expect(projectToken({ POSTHOG_TELEMETRY: '0' }, installed)).toBeUndefined();
	expect(projectToken({ DO_NOT_TRACK: '1' }, installed)).toBeUndefined();
	expect(projectToken({ VITEST: 'true' }, installed)).toBeUndefined();
	expect(projectToken(enabled, installed)).toBe(token);
	for (const invalid of ['', 'phx_personal', '  ', 'phc_short']) {
		expect(projectToken({ POSTHOG_PROJECT_TOKEN: invalid }, installed)).toBeUndefined();
		expect(projectToken({}, { posthogProjectToken: invalid })).toBeUndefined();
	}
});

it('sends one anonymous session per server with fresh IDs and only approved fields', async () => {
	const ids = new Set<string>();
	for (let index = 0; index < 2; index++) {
		const req = mockRequest();
		const telemetry = createTelemetry({
			...isolatedEnv(),
			POSTHOG_HOST: 'https://private.invalid',
		});
		assert(telemetry);
		const extra = { ...session, path: '/private', content: 'sensitive' };
		telemetry.capture(extra);
		telemetry.capture(session);
		telemetry.capture({ event: 'lore_skill_used', interface: 'mcp', skill: 'learn' });
		req.end.mockImplementation(() => req.emit('response', { destroy: vi.fn() }));
		await telemetry.close();
		expect(request).toHaveBeenCalledWith(
			'https://us.i.posthog.com/batch/',
			expect.objectContaining({ method: 'POST', agent: false }),
		);
		const body = req.end.mock.calls[0]?.[0];
		assert(body);
		const payload = JSON.parse(body);
		expect(payload.api_key).toBe(token);
		expect(payload.batch).toHaveLength(2);
		const [first, second] = payload.batch;
		expect(first.event).toBe('lore_mcp_session_started');
		expect(first.properties).toEqual({
			$process_person_profile: false,
			$geoip_disable: true,
			lore_version: SERVER_INFO.version,
			os: process.platform,
			arch: process.arch,
			interface: 'mcp',
			client: 'lore-tui',
		});
		expect(first.distinct_id).toMatch(/^[\da-f-]{36}$/);
		expect(second.distinct_id).toBe(first.distinct_id);
		ids.add(first.distinct_id);
	}
	expect(ids.size).toBe(2);
});

it('bounds bursts, flushes during an open session and stops waiting for a stalled request', async () => {
	vi.useFakeTimers();
	const req = mockRequest();
	const telemetry = createTelemetry(isolatedEnv());
	assert(telemetry);
	for (let index = 0; index < 100; index++) {
		telemetry.capture({ event: 'lore_skill_used', interface: 'mcp', skill: 'review' });
	}
	await vi.advanceTimersByTimeAsync(1000);
	const body = req.end.mock.calls[0]?.[0];
	assert(body);
	expect(JSON.parse(body).batch).toHaveLength(32);
	const closing = telemetry.close();
	await vi.advanceTimersByTimeAsync(500);
	await closing;
	expect(req.destroy).toHaveBeenCalled();
	expect(request).toHaveBeenCalledTimes(1);
	expect(vi.getTimerCount()).toBe(0);
});

it('drops offline batches without retrying or failing shutdown', async () => {
	const req = mockRequest();
	req.end.mockImplementation(() => req.emit('error', new Error('private network details')));
	const telemetry = createTelemetry(isolatedEnv());
	assert(telemetry);
	telemetry.capture(session);
	await telemetry.close();
	expect(request).toHaveBeenCalledTimes(1);
});
