import manifest from '../../package.json' with { type: 'json' };
import { RUNTIME } from '../runtime.ts';

const installedManifest = RUNTIME.packaged ? manifest : undefined;

/** Only public PostHog project tokens may be distributed or used for capture. */
export function isProjectToken(value: unknown): value is string {
	return typeof value === 'string' && /^phc_[A-Za-z0-9_-]{20,128}$/.test(value);
}

/** Use the configured destination by default. Honor opt-outs before creating a collector. */
export function projectToken(
	env: NodeJS.ProcessEnv,
	installed: object | undefined = installedManifest,
): string | undefined {
	if (env.DO_NOT_TRACK === '1' || env.VITEST) return;
	if (env.POSTHOG_TELEMETRY !== undefined && env.POSTHOG_TELEMETRY !== '1') return;
	const bundled =
		installed && 'posthogProjectToken' in installed ? installed.posthogProjectToken : undefined;
	// An explicit but invalid override must not silently send to the bundled project.
	const token = env.POSTHOG_PROJECT_TOKEN ?? bundled;
	return isProjectToken(token) ? token : undefined;
}
