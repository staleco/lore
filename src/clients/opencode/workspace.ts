import { join } from 'node:path';
import { bindingAssertion } from '../../projects/bindingAssertion.ts';
import { resolveProject } from '../../projects/resolveProject.ts';
import { validWorkspace } from '../../projects/workspace.ts';

export interface LocalLocation {
	readonly directory: string;
	readonly workspaceID?: string;
}

/** A remote workspace may use the same path on another machine. Never infer a local fallback. */
export function verifiedWorkspace(location: LocalLocation, config: string) {
	if (!location || location.workspaceID !== undefined) return;
	const { directory } = location;
	if (!validWorkspace(directory) || /\{(?:file|env):/.test(directory)) return;
	try {
		const verified = resolveProject(join(config, 'lore'), directory).bind(true);
		return { directory, expected: bindingAssertion(verified) };
	} catch {
		// Unlinked and invalid locations must be indistinguishable to other projects.
		return;
	}
}
