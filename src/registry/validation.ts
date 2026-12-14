import { parseConfiguration } from '../configuration/json.ts';
import { RegistryError } from './errors.ts';
import { contains, separate, storedPath } from './paths.ts';
import {
	MAX_REGISTRY_BYTES,
	SCHEMA_VERSION,
	type Project,
	type Registry,
	type Repository,
} from './types.ts';

const MAX_PROJECTS = 1024;
export const MAX_REPOSITORIES = 4096;
const MAX_ID_LENGTH = 64;

export function validId(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= MAX_ID_LENGTH &&
		/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)
	);
}

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
	return (
		record(value) &&
		Object.keys(value).length === keys.length &&
		keys.every((key) => Object.hasOwn(value, key))
	);
}

function project(value: unknown, directory: string): Project {
	if (!fields(value, ['id', 'policyPath', 'docsRoot', 'readOnly']))
		throw new RegistryError('invalid');
	const { id, policyPath, docsRoot, readOnly } = value;
	if (
		!validId(id) ||
		!storedPath(policyPath) ||
		!storedPath(docsRoot) ||
		typeof readOnly !== 'boolean' ||
		contains(docsRoot, policyPath)
	)
		throw new RegistryError('invalid');
	separate(directory, docsRoot);
	separate(directory, policyPath);
	return Object.freeze({ id, policyPath, docsRoot, readOnly });
}

function repository(value: unknown, directory: string, ids: Set<string>): Repository {
	if (!fields(value, ['path', 'projectId'])) throw new RegistryError('invalid');
	const { path, projectId } = value;
	if (!storedPath(path) || !validId(projectId) || !ids.has(projectId))
		throw new RegistryError('invalid');
	separate(directory, path);
	return Object.freeze({ path, projectId });
}

function compare(a: string, b: string) {
	return a < b ? -1 : a === b ? 0 : 1;
}

/** Preserve omission so updating a legacy registry does not break older readers. */
function preferences(value: Record<string, unknown>): Pick<Registry, 'discovery'> {
	const required = ['schemaVersion', 'projects', 'repositories'];
	if (!Object.hasOwn(value, 'discovery')) {
		if (!fields(value, required)) throw new RegistryError('invalid');
		return {};
	}
	if (!fields(value, [...required, 'discovery'])) throw new RegistryError('invalid');
	const { discovery } = value;
	if (discovery !== 'explicit' && discovery !== 'assisted') throw new RegistryError('invalid');
	return { discovery };
}

/** Validate the whole graph without requiring unrelated checkouts to be online. */
export function validateRegistry(value: unknown, directory: string): Registry {
	if (!record(value) || !Number.isSafeInteger(value.schemaVersion))
		throw new RegistryError('invalid');
	if (value.schemaVersion !== SCHEMA_VERSION) throw new RegistryError('unsupported');
	const settings = preferences(value);
	const { projects, repositories } = value;
	if (
		!Array.isArray(projects) ||
		projects.length > MAX_PROJECTS ||
		!Array.isArray(repositories) ||
		repositories.length > MAX_REPOSITORIES
	)
		throw new RegistryError('invalid');
	const entries = projects.map((item: unknown) => project(item, directory));
	const ids = new Set(entries.map(({ id }) => id));
	const policies = new Set(entries.map(({ policyPath }) => policyPath));
	if (ids.size !== entries.length || policies.size !== entries.length)
		throw new RegistryError('invalid');
	const links = repositories.map((item: unknown) => repository(item, directory, ids));
	if (new Set(links.map(({ path }) => path)).size !== links.length)
		throw new RegistryError('invalid');
	return Object.freeze({
		schemaVersion: SCHEMA_VERSION,
		...settings,
		projects: Object.freeze(entries.sort((a, b) => compare(a.id, b.id))),
		repositories: Object.freeze(links.sort((a, b) => compare(a.path, b.path))),
	});
}

export function decodeRegistry(bytes: Buffer, directory: string) {
	if (bytes.length > MAX_REGISTRY_BYTES) throw new RegistryError('oversized');
	let value: unknown;
	try {
		value = parseConfiguration(bytes, MAX_REGISTRY_BYTES);
	} catch {
		throw new RegistryError('invalid');
	}
	return validateRegistry(value, directory);
}

/** Validate the exact UTF-8 payload before creating any staging file. */
export function encodeRegistry(value: Registry, directory: string) {
	const bytes = Buffer.from(`${JSON.stringify(validateRegistry(value, directory), null, 2)}\n`);
	if (bytes.length > MAX_REGISTRY_BYTES) throw new RegistryError('oversized');
	return bytes;
}
