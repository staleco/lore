import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { createDocumentEngine } from '../core/documentEngine.ts';
import { discoverCategories } from '../core/documents/describe.ts';
import { createProjectSession } from '../projects/projectSession.ts';
import type { McpContext } from './types.ts';

const OPTIONS = {
	config: { type: 'string' },
	root: { type: 'string' },
	'read-only': { type: 'boolean' },
	'read-write': { type: 'boolean' },
} as const;

/** Only fixed messages from this boundary may be sent to startup stderr. */
export class StartupError extends Error {}

/** Parse launch arguments without opening the policy or granting a session. */
export function parseBinding(argv: readonly string[]) {
	const { values, tokens } = parseArgs({ args: [...argv], options: OPTIONS, tokens: true });
	const flags = tokens.filter((token) => token.kind === 'option');
	if (flags.length !== Object.keys(values).length) throw new StartupError('Duplicate option.');
	if (values['read-only'] && values['read-write'])
		throw new StartupError('Conflicting access modes.');
	if (!values.config || !isAbsolute(values.config)) {
		throw new StartupError('Provide --config with an absolute policy path.');
	}
	if (values.root !== undefined && !isAbsolute(values.root)) {
		throw new StartupError('Provide an absolute --root path.');
	}
	return {
		policyPath: values.config,
		...(values.root && { docsRoot: values.root }),
		readOnly: !values['read-write'],
	};
}

/** Establish authority before reading any protocol frame. There is no implicit root or mode override. */
export function bindServer(argv: readonly string[]): McpContext {
	let binding;
	try {
		binding = parseBinding(argv);
	} catch (cause) {
		if (cause instanceof StartupError) throw cause;
		throw new StartupError('Invalid server options. Check --config, --root and access mode.', {
			cause,
		});
	}
	try {
		const session = createProjectSession(binding);
		return Object.freeze({
			engine: createDocumentEngine(session),
			categories: () => discoverCategories(session),
			policy: session.policy,
			readOnly: session.readOnly,
		});
	} catch (cause) {
		throw new StartupError('Cannot bind project. Check the policy and documentation root.', {
			cause,
		});
	}
}
