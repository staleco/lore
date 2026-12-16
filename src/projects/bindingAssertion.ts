import { createHash, randomBytes } from 'node:crypto';
import type { Project } from '../registry/types.ts';
import type { ProjectSession } from './projectSession.ts';

interface VerifiedBinding {
	readonly workspace: string;
	readonly project: Project;
	readonly session: ProjectSession;
}

const SALT_BYTES = 16;
const ASSERTION = /^v1\.([0-9a-f]{32})\.[0-9a-f]{64}$/;

/** Canonicalize validated policy objects without changing array order or losing integer precision. */
function canonical(_key: string, value: unknown): unknown {
	if (typeof value === 'bigint') return value.toString();
	if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
	const entries: [string, unknown][] = Object.entries(value);
	return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function assertion({ workspace, project, session }: VerifiedBinding, salt: string) {
	const snapshot = JSON.stringify([workspace, project, session], canonical);
	const prefix = `v1.${salt}.`;
	return prefix + createHash('sha256').update(prefix).update(snapshot).digest('hex');
}

/** Pin one registration without retaining policy contents or a stable identifier across setups. */
export function bindingAssertion(binding: VerifiedBinding) {
	return assertion(binding, randomBytes(SALT_BYTES).toString('hex'));
}

export function validAssertion(value: unknown): value is string {
	return typeof value === 'string' && ASSERTION.test(value);
}

/** A match is only a consistency check on an independently authorized session. */
export function matchesBinding(binding: VerifiedBinding, expected: string) {
	const salt = ASSERTION.exec(expected)?.[1];
	return salt !== undefined && assertion(binding, salt) === expected;
}
