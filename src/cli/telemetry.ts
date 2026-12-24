import { telemetrySettings } from '../telemetry/config.ts';
import { readPreference, savePreference } from '../telemetry/preference.ts';
import { UsageError } from './options.ts';
import type { Output } from './output.ts';

export type TelemetryAction = 'status' | 'disable' | 'enable';

export function telemetryArguments(args: string[]): TelemetryAction {
	const [action] = args;
	if (args.length === 1 && (action === 'status' || action === 'disable' || action === 'enable'))
		return action;
	throw new UsageError('Use lore telemetry status, disable or enable.');
}

/** Keep help, invalid arguments and failed changes as private as a successful opt-out. */
export function managesTelemetry(argv: readonly string[]) {
	return argv[0] === 'telemetry' || (argv[0] === 'help' && argv[1] === 'telemetry');
}

function preferenceFor(action: TelemetryAction, env: NodeJS.ProcessEnv) {
	if (action === 'status') return readPreference(env);
	const value = action === 'disable' ? 'disabled' : 'enabled';
	savePreference(env, value);
	return value;
}

export function runTelemetry(action: TelemetryAction, env = process.env): Output {
	try {
		const preference = preferenceFor(action, env);
		const { token, reason } = telemetrySettings(env, preference);
		const lines = [
			`Telemetry: ${token ? 'enabled' : 'disabled'} (${reason})`,
			`Saved preference: ${preference}`,
		];
		if (action !== 'status')
			lines.push('Restart running MCP servers and TUI sessions to apply changes.');
		return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
	} catch {
		return {
			code: 1,
			stdout: '',
			stderr:
				'Could not access the telemetry preference. Check private storage and locks. Set POSTHOG_TELEMETRY=0 to opt out.\n',
		};
	}
}
