/** Only the launching developer can opt in. Never load a workspace or site .env file. */
export function projectToken(env: NodeJS.ProcessEnv): string | undefined {
	if (env.POSTHOG_TELEMETRY !== '1' || env.DO_NOT_TRACK === '1' || env.VITEST) return;
	const token = env.POSTHOG_PROJECT_TOKEN;
	if (token && /^phc_[A-Za-z0-9_-]{20,128}$/.test(token)) return token;
}
