import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { createProjectSession, type ProjectSession } from './projectSession.ts';

export const MAX_POLICY_BYTES = 1024 * 1024;

export interface PolicyBinding {
	readonly policyPath: string;
	readonly docsRoot?: string;
}

export type BindingProblem =
	| 'missing policy'
	| 'oversized policy'
	| 'invalid policy'
	| 'conflicting root'
	| 'unavailable root';

type SessionCheck =
	| { state: 'verified'; target: Required<PolicyBinding>; session: ProjectSession }
	| { state: BindingProblem };

export type BindingCheck =
	{ state: 'verified'; target: Required<PolicyBinding> } | { state: BindingProblem };

/** Resolve a supplied policy and pin its canonical root without discovering documents. */
export function verifyBinding(binding: PolicyBinding): BindingCheck {
	const result = checkSession(binding, true);
	return result.state === 'verified' ? { state: 'verified', target: result.target } : result;
}

/** Retain the exact validated session so a registry launch never reopens the policy. */
export function checkSession(binding: PolicyBinding, readOnly: boolean): SessionCheck {
	if (!isAbsolute(binding.policyPath)) return { state: 'invalid policy' };
	let policyPath: string;
	try {
		policyPath = realpathSync.native(binding.policyPath);
		const stats = statSync(policyPath);
		if (!stats.isFile()) return { state: 'missing policy' };
		if (stats.size > MAX_POLICY_BYTES) return { state: 'oversized policy' };
	} catch {
		return { state: 'missing policy' };
	}
	try {
		const session = createProjectSession({ ...binding, policyPath, readOnly });
		return { state: 'verified', target: { policyPath, docsRoot: session.docsRoot }, session };
	} catch (error) {
		if (error instanceof Error) {
			if (error.message === 'Conflicting documentation roots.')
				return { state: 'conflicting root' };
			if ('path' in error && error.path === policyPath) return { state: 'missing policy' };
			if (error.message === 'Expected a documentation directory.' || 'code' in error) {
				return { state: 'unavailable root' };
			}
		}
		return { state: 'invalid policy' };
	}
}
