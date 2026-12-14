import {
	adapterFailure,
	changeAdapter,
	OPEN_CODE_SUPPORT,
	type AdapterAction,
} from '../clients/opencode/installation.ts';
import { registryDirectory } from '../registry/location.ts';
import { flags, UsageError } from './options.ts';
import type { Output } from './output.ts';

export interface ClientCommand {
	readonly action: AdapterAction;
	readonly apply: boolean;
}

export function clientArguments(action: AdapterAction, args: string[]): ClientCommand {
	const [platform, ...options] = args;
	if (platform !== 'opencode') throw new UsageError('Expected platform: opencode.');
	const { apply } = flags(options, { apply: { type: 'boolean' } });
	return { action, apply: apply ?? false };
}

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

export function runClient({ action, apply }: ClientCommand): Output {
	const pending = action === 'install' && OPEN_CODE_SUPPORT !== 'verified';
	const notice = 'Installation requires verified OpenCode V2 loading and location isolation.';
	if (pending && apply) return { code: 1, stdout: '', stderr: `${notice}\n` };
	try {
		const result = changeAdapter(registryDirectory(), action, apply);
		const message = `${MESSAGES[result]}\n`;
		return { code: 0, stdout: pending ? `${message}${notice}\n` : message, stderr: '' };
	} catch (error) {
		return { code: 1, stdout: '', stderr: `${adapterFailure(error)}\n` };
	}
}
