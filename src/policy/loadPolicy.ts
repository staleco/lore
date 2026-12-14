import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { validatePolicy } from './validation.ts';

/** Load only an explicit policy. Resolve its root from the policy, never the launch directory. */
export function loadPolicy(path: string) {
	if (!isAbsolute(path)) throw new Error('An absolute policy path is required.');
	const policyPath = realpathSync.native(path);
	if (!statSync(policyPath).isFile()) throw new Error('Expected a policy file.');
	const content = readFileSync(policyPath, 'utf8');
	let raw: unknown;
	try {
		raw = JSON.parse(content);
	} catch (cause) {
		throw new Error('Invalid policy JSON.', { cause });
	}
	const parsed = validatePolicy(raw);
	const docsRoot = realpathSync.native(resolve(dirname(policyPath), parsed.docsRoot));
	const location = relative(docsRoot, policyPath);
	if (!isAbsolute(location) && !location.startsWith(`..${sep}`)) {
		throw new Error('Policy must be outside the documentation root.');
	}
	return { docsRoot, policy: parsed.policy };
}
