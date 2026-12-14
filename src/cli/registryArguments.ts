import { absolutePath } from '../registry/paths.ts';
import { validId } from '../registry/validation.ts';
import { flags, UsageError } from './options.ts';

export type RegistryCommand =
	| { action: 'init' | 'list' }
	| { action: 'show'; id: string }
	| { action: 'add'; id: string; policyPath: string; docsRoot?: string; readOnly: boolean }
	| { action: 'link'; id: string; repo: string }
	| { action: 'unlink'; repo: string };

export function projectId(id?: string) {
	if (!validId(id))
		throw new UsageError('Use a project ID of 1–64 lowercase letters, digits or internal hyphens.');
	return id;
}

function repository(args: string[]) {
	const { repo } = flags(args, { repo: { type: 'string' } });
	if (!absolutePath(repo)) throw new UsageError('Supply --repo with an absolute repository path.');
	return repo;
}

function project(args: string[]): RegistryCommand {
	const [action, name, ...rest] = args;
	if (action === 'list' && args.length === 1) return { action };
	if (action === 'show' && !rest.length) return { action, id: projectId(name) };
	if (action !== 'add')
		throw new UsageError('Expected project add, list or show. Check the arguments.');
	const id = projectId(name);
	const options = flags(rest, {
		config: { type: 'string' },
		root: { type: 'string' },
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
		...(options.root && { docsRoot: options.root }),
		readOnly: !options['read-write'],
	};
}

/** No implicit repository, project or write consent. */
export function registryArguments(name: string, args: string[]): RegistryCommand {
	if (name === 'init' && !args.length) return { action: 'init' };
	if (name === 'project') return project(args);
	if (name === 'link')
		return { action: 'link', id: projectId(args[0]), repo: repository(args.slice(1)) };
	if (name === 'unlink') return { action: 'unlink', repo: repository(args) };
	throw new UsageError('Unexpected registry arguments.');
}
