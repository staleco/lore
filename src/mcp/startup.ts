import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { createDocumentEngine } from '../core/documentEngine.ts';
import { discoverCategories } from '../core/documents/describe.ts';
import { matchesBinding, validAssertion } from '../projects/bindingAssertion.ts';
import { createProjectSession } from '../projects/projectSession.ts';
import { resolveProject, type ProjectSelector } from '../projects/resolveProject.ts';
import { validWorkspace } from '../projects/workspace.ts';
import { registryDirectory } from '../registry/location.ts';
import type { McpContext } from './types.ts';

const OPTIONS = {
	config: { type: 'string' },
	workspace: { type: 'string' },
	'expect-binding': { type: 'string' },
	root: { type: 'string' },
	'read-only': { type: 'boolean' },
	'read-write': { type: 'boolean' },
} as const;

/** Only fixed messages from this boundary may be sent to startup stderr. */
export class StartupError extends Error {}

type LaunchBinding = ProjectSelector & { readonly readOnly: boolean; readonly expected?: string };

/** Parse launch arguments without opening the policy or granting a session. */
export function parseBinding(argv: readonly string[]): LaunchBinding {
	const { values, tokens } = parseArgs({ args: [...argv], options: OPTIONS, tokens: true });
	const flags = tokens.filter((token) => token.kind === 'option');
	if (flags.length !== Object.keys(values).length) throw new StartupError('Duplicate option.');
	if (values['read-only'] && values['read-write'])
		throw new StartupError('Conflicting access modes.');
	const readOnly = !values['read-write'];
	const expected = values['expect-binding'];
	if (
		expected !== undefined &&
		(!values.workspace || !values['read-only'] || !validAssertion(expected))
	)
		throw new StartupError('Use a valid --expect-binding with --workspace and --read-only.');
	if (values.workspace !== undefined) {
		if (
			values.config !== undefined ||
			values.root !== undefined ||
			!validWorkspace(values.workspace)
		)
			throw new StartupError('Use an absolute --workspace without --config or --root.');
		return { workspace: values.workspace, readOnly, ...(expected && { expected }) };
	}
	if (!values.config || !isAbsolute(values.config)) {
		throw new StartupError('Provide --config or --workspace with an absolute path.');
	}
	if (values.root !== undefined && !isAbsolute(values.root)) {
		throw new StartupError('Provide an absolute --root path.');
	}
	return {
		policyPath: values.config,
		...(values.root && { docsRoot: values.root }),
		readOnly,
	};
}

function launchSession(binding: LaunchBinding) {
	if (!('workspace' in binding)) return createProjectSession(binding);
	const verified = resolveProject(registryDirectory(), binding.workspace).bind(binding.readOnly);
	if (binding.expected !== undefined && !matchesBinding(verified, binding.expected))
		throw new Error('Workspace binding changed.');
	return verified.session;
}

/** Establish authority before reading any protocol frame. There is no implicit root or mode override. */
export function bindServer(argv: readonly string[]): McpContext {
	let binding: LaunchBinding;
	try {
		binding = parseBinding(argv);
	} catch (cause) {
		if (cause instanceof StartupError) throw cause;
		throw new StartupError('Invalid server options. Check the project selector and access mode.', {
			cause,
		});
	}
	try {
		const session = launchSession(binding);
		return Object.freeze({
			engine: createDocumentEngine(session),
			categories: () => discoverCategories(session),
			policy: session.policy,
			readOnly: session.readOnly,
		});
	} catch (cause) {
		if ('workspace' in binding) {
			throw new StartupError(
				'Cannot bind workspace. Check lore status --workspace and the requested access mode.',
				{ cause },
			);
		}
		throw new StartupError('Cannot bind project. Check the policy and documentation root.', {
			cause,
		});
	}
}
