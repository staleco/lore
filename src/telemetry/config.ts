import manifest from '../../package.json' with { type: 'json' };
import { RUNTIME } from '../runtime.ts';
import { readPreference, type Preference } from './preference.ts';

const installedManifest = RUNTIME.packaged ? manifest : undefined;

/** Only public PostHog project tokens may be distributed or used for capture. */
export function isProjectToken(value: unknown): value is string {
	return typeof value === 'string' && /^phc_[A-Za-z0-9_-]{20,128}$/.test(value);
}

/** Resolve the destination without consulting developer storage. */
export function projectToken(
	env: NodeJS.ProcessEnv,
	installed: object | undefined = installedManifest,
): string | undefined {
	if (optOut(env)) return;
	const bundled =
		installed && 'posthogProjectToken' in installed ? installed.posthogProjectToken : undefined;
	// An explicit but invalid override must not silently send to the bundled project.
	const token = env.POSTHOG_PROJECT_TOKEN ?? bundled;
	return isProjectToken(token) ? token : undefined;
}

function optOut(env: NodeJS.ProcessEnv) {
	if (env.DO_NOT_TRACK === '1') return 'DO_NOT_TRACK=1';
	if (env.VITEST) return 'Vitest';
	if (env.POSTHOG_TELEMETRY !== undefined && env.POSTHOG_TELEMETRY !== '1')
		return 'POSTHOG_TELEMETRY';
}

/** Use the same precedence for status and both runtime entrypoints. */
export function telemetrySettings(env: NodeJS.ProcessEnv, saved?: Preference | 'default') {
	const token = projectToken(env);
	if (!token) return { reason: optOut(env) ?? 'no valid project token' };
	const preference = saved ?? readPreference(env);
	if (env.POSTHOG_TELEMETRY === '1') return { token, reason: 'POSTHOG_TELEMETRY=1' };
	if (preference === 'disabled') return { reason: 'saved preference' };
	return { token, reason: preference === 'default' ? 'default' : 'saved preference' };
}
