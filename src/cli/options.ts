import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

/** Node's own parse errors can include private paths or raw input. */
export class UsageError extends Error {}

/** Accept only the named options for this operation, each at most once. */
export function flags<const T extends ParseArgsOptionsConfig>(args: string[], options: T) {
	try {
		const { values, tokens } = parseArgs({ args, options, tokens: true });
		if (tokens.length !== Object.keys(values).length)
			throw new UsageError('Duplicate or unexpected option.');
		return values;
	} catch (cause) {
		if (cause instanceof UsageError) throw cause;
		throw new UsageError('Unexpected argument or missing option value.', { cause });
	}
}
