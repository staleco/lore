import { RegistryError } from '../../registry/errors.ts';
import { withWriter } from '../../registry/lock.ts';
import {
	adapterLayout,
	AdapterError,
	checkDirectories,
	checkSeparation,
	conflict,
} from './layout.ts';
import { inspectAdapter } from './ownership.ts';
import { preflight } from './preflight.ts';
import { publishAdapter, restoreAdapter } from './publication.ts';

export type AdapterAction = 'install' | 'restore';

/** Experimental opt-in permits installation without changing the verified support level. */
export const OPEN_CODE_SUPPORT: 'preview' | 'verified' = 'preview';

/** Preview and application use the same preconditions. Recheck the plan under the registry lock. */
export function changeAdapter(directory: string, action: AdapterAction, apply: boolean) {
	const layout = adapterLayout(directory);
	checkSeparation(layout);
	const before = inspectAdapter(layout);
	if (action === 'restore' && !before.installed) return 'absent';
	const settings = action === 'install' ? preflight(layout) : undefined;
	if (action === 'install' && before.installed) return 'installed';
	if (!apply) return action;
	return withWriter(layout.location, (check) => {
		checkDirectories(layout, before.parent);
		checkSeparation(layout);
		if (before.installed) {
			restoreAdapter(layout, before, check);
			return 'removed';
		}
		if (!settings) conflict();
		publishAdapter(layout, before.parent, () => {
			check();
			checkDirectories(layout, before.parent);
			settings();
		});
		return 'added';
	});
}

export function adapterFailure(error: unknown) {
	if (error instanceof AdapterError) return error.message;
	if (error instanceof RegistryError && error.problem === 'missing')
		return 'Initialize the private Lore registry with lore init --registry-only first.';
	if (error instanceof RegistryError && error.problem === 'locked') return error.message;
	return 'Adapter change failed. Check storage, ownership and conflicts before retrying.';
}
