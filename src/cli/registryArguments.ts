import { validDiscoveryMode } from '../registry/discovery.ts';
import { absolutePath } from '../registry/paths.ts';
import type { DiscoveryMode } from '../registry/types.ts';
import { MAX_REPOSITORIES, validId } from '../registry/validation.ts';
import { flags, UsageError } from './options.ts';

const REPO_OPTION = { type: 'string', multiple: true } as const;
const REPO_USAGE = 'Supply --repo with an absolute repository path.';

export type RegistryCommand =
	| { action: 'init'; registryOnly: boolean }
	| { action: 'edit' }
	| { action: 'list' | 'discovery-get'; json?: true }
	| { action: 'discovery-set'; mode: DiscoveryMode }
	| { action: 'show'; id: string; json?: true }
	| { action: 'remove'; id: string; unlink: boolean }
	| {
			action: 'add';
			id: string;
			policyPath: string;
			docsRoot?: string;
			readOnly: boolean;
			repositories: readonly string[];
	  }
	| { action: 'link'; id: string; repositories: readonly string[] }
	| { action: 'unlink'; repo: string };

export function projectId(id?: string) {
	if (!validId(id))
		throw new UsageError('Use a project ID of 1–64 lowercase letters, digits or internal hyphens.');
	return id;
}

function repositories(paths: string[] | undefined) {
	if (!paths?.length || !paths.every(absolutePath)) throw new UsageError(REPO_USAGE);
	if (paths.length > MAX_REPOSITORIES)
		throw new UsageError(`Supply at most ${MAX_REPOSITORIES} --repo paths.`);
	return paths;
}

function project(args: string[]): RegistryCommand {
	const [action, name, ...rest] = args;
	if (action === 'list') {
		const { json } = flags(args.slice(1), { json: { type: 'boolean' } });
		return { action, ...(json && { json: true }) };
	}
	if (action === 'show') {
		const id = projectId(name);
		const { json } = flags(rest, { json: { type: 'boolean' } });
		return { action, id, ...(json && { json: true }) };
	}
	if (action === 'remove') {
		const id = projectId(name);
		const { unlink = false } = flags(rest, { unlink: { type: 'boolean' } });
		return { action, id, unlink };
	}
	if (action !== 'add')
		throw new UsageError('Expected project add, list, show or remove. Check the arguments.');
	const id = projectId(name);
	const options = flags(rest, {
		config: { type: 'string' },
		root: { type: 'string' },
		repo: REPO_OPTION,
		'read-write': { type: 'boolean' },
	});
	if (!absolutePath(options.config))
		throw new UsageError('Supply --config with an absolute policy path.');
	if (options.root !== undefined && !absolutePath(options.root))
		throw new UsageError('Use an absolute --root path.');
	return {
		action,
		id,
		policyPath: options.config,
		repositories: options.repo ? repositories(options.repo) : [],
		...(options.root && { docsRoot: options.root }),
		readOnly: !options['read-write'],
	};
}

/** No implicit repository, project or write consent. */
export function registryArguments(name: string, args: string[]): RegistryCommand {
	if (name === 'init') {
		const values = flags(args, { 'registry-only': { type: 'boolean' } });
		return { action: 'init', registryOnly: values['registry-only'] ?? false };
	}
	if (name === 'edit' && !args.length) return { action: 'edit' };
	if (name === 'discovery') {
		if (!args.length) return { action: 'discovery-get' };
		if (args.length === 1 && args[0] === '--json') return { action: 'discovery-get', json: true };
		if (args.length === 2 && args[0] === 'set' && validDiscoveryMode(args[1])) {
			return { action: 'discovery-set', mode: args[1] };
		}
		throw new UsageError('Use discovery [--json] or discovery set explicit|assisted.');
	}
	if (name === 'project') return project(args);
	if (name === 'link') {
		const id = projectId(args[0]);
		const { repo } = flags(args.slice(1), { repo: REPO_OPTION });
		return { action: 'link', id, repositories: repositories(repo) };
	}
	if (name === 'unlink') {
		const { repo } = flags(args, { repo: { type: 'string' } });
		if (!absolutePath(repo)) throw new UsageError(REPO_USAGE);
		return { action: 'unlink', repo };
	}
	throw new UsageError('Unexpected registry arguments.');
}
