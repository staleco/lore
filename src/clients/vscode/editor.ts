import { isRecord } from '../../mcp/arguments.ts';
import { nonblank } from '../launch.ts';

const EDITOR_FIELDS = [
	'type',
	'command',
	'args',
	'cwd',
	'env',
	'envFile',
	'dev',
	'sandboxEnabled',
	'sandbox',
];

function only(value: Record<string, unknown>, ...fields: string[]) {
	return Object.keys(value).every((key) => fields.includes(key));
}

function validOption(option: unknown) {
	return (
		typeof option === 'string' ||
		(isRecord(option) &&
			only(option, 'label', 'value') &&
			typeof option.value === 'string' &&
			(option.label === undefined || typeof option.label === 'string'))
	);
}

function validInput(input: Record<string, unknown>) {
	const { type, args, options, password } = input;
	if (type === 'command')
		return (
			only(input, 'id', 'type', 'command', 'args') &&
			nonblank(input.command) &&
			(args === undefined || typeof args === 'string' || Array.isArray(args) || isRecord(args))
		);
	if (typeof input.description !== 'string') return false;
	if (input.default !== undefined && typeof input.default !== 'string') return false;
	const fields = ['id', 'type', 'description', 'default'];
	if (type === 'promptString')
		return (
			only(input, ...fields, 'password') &&
			(password === undefined || typeof password === 'boolean')
		);
	return (
		type === 'pickString' &&
		only(input, ...fields, 'options') &&
		Array.isArray(options) &&
		options.every(validOption)
	);
}

/** Check declarations only. Never prompt, resolve a default or invoke an input command. */
function validInputs(inputs: unknown) {
	if (!Array.isArray(inputs)) return false;
	const ids = new Set<string>();
	for (const input of inputs) {
		if (!isRecord(input) || !nonblank(input.id) || ids.has(input.id) || !validInput(input))
			return false;
		ids.add(input.id);
	}
	return true;
}

function validDev(dev: unknown) {
	if (!isRecord(dev) || !only(dev, 'watch', 'debug')) return false;
	const { watch, debug } = dev;
	if (watch !== undefined && !nonblank(watch) && !(Array.isArray(watch) && watch.every(nonblank)))
		return false;
	if (debug === undefined) return true;
	if (!isRecord(debug)) return false;
	if (debug.type === 'node') return only(debug, 'type');
	return (
		debug.type === 'debugpy' &&
		only(debug, 'type', 'debugpyPath') &&
		(debug.debugpyPath === undefined || nonblank(debug.debugpyPath))
	);
}

function validRules(rules: unknown, ...fields: string[]) {
	return (
		rules === undefined ||
		(isRecord(rules) &&
			only(rules, ...fields) &&
			Object.values(rules).every((list) => Array.isArray(list) && list.every(nonblank)))
	);
}

/** Only server-level rules can grant access. Neither scope affects a Lore probe. */
function validSandbox(value: unknown, server: boolean) {
	if (value === undefined) return true;
	return (
		isRecord(value) &&
		only(value, 'filesystem', 'network') &&
		validRules(value.filesystem, 'denyRead', 'denyWrite', ...(server ? ['allowWrite'] : [])) &&
		validRules(value.network, 'deniedDomains', ...(server ? ['allowedDomains'] : []))
	);
}

export function validEditorFile(value: Record<string, unknown>) {
	return (
		only(value, 'servers', '$schema', 'inputs', 'sandbox') &&
		(value.$schema === undefined || typeof value.$schema === 'string') &&
		(value.inputs === undefined || validInputs(value.inputs)) &&
		validSandbox(value.sandbox, false)
	);
}

export function validEditorLaunch(server: Record<string, unknown>) {
	const { envFile, dev, sandboxEnabled, sandbox } = server;
	return (
		only(server, ...EDITOR_FIELDS) &&
		(envFile === undefined || nonblank(envFile)) &&
		(dev === undefined || validDev(dev)) &&
		(sandboxEnabled === undefined || typeof sandboxEnabled === 'boolean') &&
		validSandbox(sandbox, true)
	);
}
