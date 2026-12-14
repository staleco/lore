import { documentPaths } from '../../filesystem/confinement.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';
import { decisionNumber, highestDecision, nextDecision } from './numbering.ts';

/** Resolve one unambiguous decision using visible filenames, never frontmatter claims. */
export function lookupDecision(session: ProjectSession, input: string): string {
	const { adr } = session.policy;
	const value = input.trim();
	if (!/^\d+$/.test(value) || value.length > adr.digits) throw new Error('Invalid ADR number.');
	const wanted = Number(value);
	let result: string | undefined;
	for (const path of documentPaths(session)) {
		if (decisionNumber(path, adr) !== wanted) continue;
		if (result) throw new Error('Multiple files matched the ADR number.');
		result = path;
	}
	if (!result) throw new Error('ADR not found.');
	return result;
}

/** Find the current high-water mark without reading document bodies. */
export function nextAdrNumber(session: ProjectSession) {
	const { adr } = session.policy;
	let highest: number | undefined;
	for (const path of documentPaths(session)) {
		highest = highestDecision(highest, path, adr);
	}
	return nextDecision(highest, adr);
}
