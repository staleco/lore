import type { nextAdrNumber } from '../core/decisions/lookup.ts';
import { renderAdrTemplate } from '../core/decisions/template.ts';
import { createDocumentEngine } from '../core/documentEngine.ts';
import type { listDocuments } from '../core/documents/list.ts';
import type { searchDocuments } from '../core/documents/search.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { RegistryError } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import type { DocumentCommand, DocumentSelector } from './documentArguments.ts';
import { formatJson, type Output } from './output.ts';

/** Keep Markdown layout without letting a document issue terminal commands. */
function display(text: string, multiline = false) {
	return text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, (char) =>
		multiline && (char === '\n' || char === '\t') ? char : '\uFFFD',
	);
}

function searchOutput({ results, totalMatchedFiles }: ReturnType<typeof searchDocuments>) {
	if (!totalMatchedFiles) return 'No matches.\n';
	const lines: string[] = [];
	for (const { path, matches } of results) {
		lines.push(display(path));
		for (const match of matches) lines.push(`  ${match.lineNumber}: ${display(match.line)}`);
	}
	if (results.length < totalMatchedFiles)
		lines.push(`Showing ${results.length} of ${totalMatchedFiles} matching files.`);
	return `${lines.join('\n')}\n`;
}

function listOutput({ docs, returned, totalMatched }: ReturnType<typeof listDocuments>) {
	if (!totalMatched) return 'No documents.\n';
	const lines = docs.map(({ path, frontmatter }) => {
		const status = frontmatter.status ? ` [${display(frontmatter.status)}]` : '';
		const title = frontmatter.title ? ` — ${display(frontmatter.title)}` : '';
		return `${display(path)}${status}${title}`;
	});
	if (returned < totalMatched)
		lines.push(`Showing ${returned} of ${totalMatched} matching documents.`);
	return `${lines.join('\n')}\n`;
}

function nextAdrOutput(preview: ReturnType<typeof nextAdrNumber>) {
	const lines = [`Highest: ${preview.highestNumber ?? 'none'}`, `Next: ${preview.nextNumber}`];
	if (preview.bucketDirectory !== null) lines.push(`Bucket: ${display(preview.bucketDirectory)}`);
	lines.push(`Prefix: ${display(preview.suggestedPathPrefix)}`);
	return `${lines.join('\n')}\n`;
}

function bindSession(selector: DocumentSelector) {
	const directory = registryDirectory();
	if (selector.workspace !== undefined)
		return resolveProject(directory, selector.workspace).bind(true).session;
	const project = findProject(readRegistry(directory), selector.project);
	return bindRegisteredProject(directory, project, true).session;
}

function failureMessage(action: DocumentCommand['action'], error: unknown) {
	const message = error instanceof Error ? error.message : '';
	if (action === 'read')
		return 'Cannot read document. Check the relative Markdown path, access and size limit.';
	if (action === 'search')
		return 'Cannot search documents. Check file access, encoding and size limits.';
	if (action === 'list' || action === 'adr-list')
		return 'Cannot list documents. Check file access, encoding and size limits.';
	if (action === 'adr-next' || action === 'adr-template') {
		return message === 'Decision number space exhausted.'
			? 'Decision number space exhausted for this project.'
			: 'Cannot preview next ADR number. Check project policy and directory access.';
	}
	if (message === 'Invalid ADR number.') return 'Invalid ADR number for this project.';
	if (message === 'Multiple files matched the ADR number.')
		return 'Multiple files matched that ADR number. Inspect the decision directory.';
	if (message === 'ADR not found.') return 'ADR not found. Check lore adr list.';
	return 'Cannot read ADR. Check the decision number, access and size limit.';
}

function execute(command: DocumentCommand) {
	const session = bindSession(command);
	const engine = createDocumentEngine(session);
	switch (command.action) {
		case 'read': {
			const res = engine.read({ path: command.path });
			return command.json ? formatJson(res) : display(res.content, true);
		}
		case 'search': {
			const res = engine.search({ query: command.query });
			return command.json ? formatJson(res) : searchOutput(res);
		}
		case 'list': {
			const res = engine.list({
				...(command.category !== undefined && { category: command.category }),
				...(command.status !== undefined && { status: command.status }),
				...(command.limit !== undefined && { limit: command.limit }),
			});
			return command.json ? formatJson(res) : listOutput(res);
		}
		case 'adr-list': {
			const res = engine.list({
				category: session.policy.adr.directory,
				...(command.status !== undefined && { status: command.status }),
				...(command.limit !== undefined && { limit: command.limit }),
			});
			return command.json ? formatJson(res) : listOutput(res);
		}
		case 'adr-read': {
			const res = engine.read({ adrNumber: command.adrNumber });
			return command.json ? formatJson(res) : display(res.content, true);
		}
		case 'adr-next': {
			const res = engine.nextAdrNumber();
			return command.json ? formatJson(res) : nextAdrOutput(res);
		}
		case 'adr-template': {
			const preview = engine.nextAdrNumber();
			const rendered = renderAdrTemplate(preview, {
				title: command.title,
				slug: command.slug,
				...(command.status !== undefined && { status: command.status }),
			});
			return command.json ? formatJson(rendered) : rendered.content;
		}
	}
}

/** Bind once per invocation, even for a project registered with write access. */
export function runDocument(command: DocumentCommand): Output {
	try {
		return { code: 0, stdout: execute(command), stderr: '' };
	} catch (error) {
		if (error instanceof RegistryError)
			return { code: 1, stdout: '', stderr: `${error.message}\n` };
		return { code: 1, stdout: '', stderr: `${failureMessage(command.action, error)}\n` };
	}
}
