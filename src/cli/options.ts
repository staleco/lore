import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

/** Node's own parse errors can include private paths or raw input. */
export class UsageError extends Error {}

/** Allow repeats only for options explicitly declared as multiple. */
export function flags<const T extends ParseArgsOptionsConfig>(args: string[], options: T) {
	try {
		const { values, tokens } = parseArgs({ args, options, tokens: true });
		const seen = new Set<string>();
		for (const token of tokens) {
			if (token.kind !== 'option' || (seen.has(token.name) && !options[token.name]?.multiple))
				throw new UsageError('Duplicate or unexpected option.');
			seen.add(token.name);
		}
		return values;
	} catch (cause) {
		if (cause instanceof UsageError) throw cause;
		throw new UsageError('Unexpected argument or missing option value.', { cause });
	}
}
