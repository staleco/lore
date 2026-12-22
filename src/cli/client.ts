import {
	adapterFailure,
	changeAdapter,
	OPEN_CODE_SUPPORT,
	type AdapterAction,
} from '../clients/opencode/installation.ts';
import { registryDirectory } from '../registry/location.ts';
import { RUNTIME } from '../runtime.ts';
import { flags, UsageError } from './options.ts';
import type { Output } from './output.ts';

export interface ClientCommand {
	readonly action: AdapterAction;
	readonly apply: boolean;
	readonly experimental: boolean;
}

export function clientArguments(action: AdapterAction, args: string[]): ClientCommand {
	const [platform, ...options] = args;
	if (platform !== 'opencode') throw new UsageError('Expected platform: opencode.');
	const { apply, experimental } = flags(options, {
		apply: { type: 'boolean' },
		experimental: { type: 'boolean' },
	});
	if (experimental && action !== 'install')
		throw new UsageError('--experimental is only valid for install opencode.');
	return { action, apply: apply ?? false, experimental: experimental ?? false };
}

const OPT_IN = 'For experimental global installation, use --experimental --apply.';
const UNVERIFIED = 'Experimental: OpenCode V2 loading and workspace selection are unverified.';

const MESSAGES = {
	install:
		'Preview: add opencode/plugins/lore.ts and lore/opencode-plugin.json under the configuration base.\nScope: global plugin, read-only access in linked local workspaces.',
	restore:
		'Preview: remove the owned OpenCode plugin and receipt, including an empty plugin directory created by Lore. Use --apply to confirm.',
	added: 'OpenCode adapter installed. Verify the connection in the intended location.',
	removed: 'OpenCode adapter removed. Verify that the connection has closed.',
	installed: 'OpenCode adapter already installed.',
	absent: 'OpenCode adapter already absent.',
};

export function runClient({ action, apply, experimental }: ClientCommand): Output {
	if (RUNTIME.packaged) {
		return {
			code: 1,
			stdout: '',
			stderr: 'Manage the OpenCode plugin from the original Lore checkout, not the npm package.\n',
		};
	}
	const pending = action === 'install' && OPEN_CODE_SUPPORT !== 'verified';
	if (pending && apply && !experimental) {
		const notice = 'Installation requires verified OpenCode V2 support unless you opt in.';
		return { code: 1, stdout: '', stderr: `${notice} ${OPT_IN}\n` };
	}
	try {
		const result = changeAdapter(registryDirectory(), action, apply);
		const lines = [MESSAGES[result]];
		if (pending) lines.push(UNVERIFIED);
		if (pending && result === 'install') lines.push(OPT_IN);
		return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
	} catch (error) {
		return { code: 1, stdout: '', stderr: `${adapterFailure(error)}\n` };
	}
}
