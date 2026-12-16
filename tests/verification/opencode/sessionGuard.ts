import type { LocalLocation } from '../../../src/clients/opencode/workspace.ts';
import { isRecord } from '../../../src/mcp/arguments.ts';
import type { ProjectSession } from '../../../src/projects/projectSession.ts';
import { resolveProject } from '../../../src/projects/resolveProject.ts';
import { repositoryPath } from '../../../src/registry/paths.ts';

interface Launch {
	readonly directory: string;
	readonly workspace: string;
	readonly sessionID: string;
}

interface Host {
	readonly location: LocalLocation;
	session(): { id: string; location: LocalLocation; parentID?: string; fork?: unknown };
}

type Call = { readonly sessionID: string; readonly signal: AbortSignal };
type Read = (path: string) => Promise<string>;
const DOCUMENT = 'common.md';

/** Only the fixture read is representable on this channel. Never relay the input object. */
function fixtureRead(name: string, input: unknown) {
	return (
		name === 'read_doc' &&
		isRecord(input) &&
		Object.getPrototypeOf(input) === Object.prototype &&
		Reflect.ownKeys(input).length === 1 &&
		Object.getOwnPropertyDescriptor(input, 'path')?.value === DOCUMENT
	);
}

function local(location: LocalLocation, workspace: string) {
	return location.workspaceID === undefined && location.directory === workspace;
}

/** The synthetic host supplies observations, never the authority for selecting a project. */
export function sessionGuard(
	{ directory, workspace, sessionID }: Launch,
	host: Host,
	open: (session: ProjectSession) => Read,
) {
	function matches() {
		const session = host.session();
		return (
			session.id === sessionID &&
			session.parentID === undefined &&
			session.fork === undefined &&
			local(host.location, workspace) &&
			local(session.location, workspace)
		);
	}

	try {
		if (!sessionID.trim() || !matches()) return;
		const project = resolveProject(directory, workspace);
		if (repositoryPath(workspace) !== workspace) return;
		const { session } = project.bind(true);
		return guardedRead(sessionID, matches, open(session));
	} catch {
		// A refused launch exposes no executor or project details.
		return;
	}
}

/** A captured executor shares the original revocation state, even after a replacement starts. */
function guardedRead(sessionID: string, matches: () => boolean, read: Read) {
	let active = true;
	let pending: PromiseWithResolvers<undefined> | undefined;

	function dispose() {
		active = false;
		pending?.resolve(undefined);
	}

	function authorized(call: Call) {
		return active && call.sessionID === sessionID && !call.signal.aborted && matches();
	}

	async function execute(call: Call, name: string, input: unknown) {
		if (!active) return;
		try {
			if (!fixtureRead(name, input)) return;
			if (!authorized(call)) return dispose();
			if (pending) return;
			pending = Promise.withResolvers<undefined>();
			call.signal.addEventListener('abort', dispose, { once: true });
			try {
				const content = await Promise.race([pending.promise, read(DOCUMENT)]);
				if (!authorized(call)) return dispose();
				return content;
			} finally {
				call.signal.removeEventListener('abort', dispose);
				pending = undefined;
			}
		} catch {
			dispose();
		}
	}

	return Object.freeze({ execute, dispose });
}
