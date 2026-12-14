import type { listProjects, showProject } from '../registry/projects.ts';

function mode(readOnly: boolean) {
	return readOnly ? 'read-only' : 'read-write';
}

/** Summaries intentionally omit all local paths. */
export function projectList(entries: ReturnType<typeof listProjects>) {
	const width = Math.max('PROJECT'.length, ...entries.map((entry) => entry.id.length));
	const lines = [`${'PROJECT'.padEnd(width)}  ACCESS      REPOSITORIES`];
	for (const { id, readOnly, count } of entries) {
		lines.push(`${id.padEnd(width)}  ${mode(readOnly).padEnd(10)}  ${count}`);
	}
	const links = entries.reduce((sum, entry) => sum + entry.count, 0);
	lines.push(`Projects: ${entries.length} · Repositories: ${links}`);
	return lines.join('\n');
}

/** Show the selected stored record, including paths needed for stale mapping recovery. */
export function projectDetails({ project, repositories }: ReturnType<typeof showProject>) {
	return [
		`Project: ${project.id}`,
		`Registered mode: ${mode(project.readOnly)}`,
		`Policy: ${project.policyPath}`,
		`Documentation root: ${project.docsRoot}`,
		`Repositories: ${repositories.length}`,
		...repositories.map((path) => `  ${path}`),
	].join('\n');
}
