import { createDocumentEngine } from '../core/documentEngine.ts';
import type { searchDocuments } from '../core/documents/search.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { RegistryError } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import type { Output } from './output.ts';

export type DocumentCommand =
	| { action: 'search'; workspace: string; query: string }
	| { action: 'read'; workspace: string; path: string };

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

/** Bind once per invocation, even for a project registered with write access. */
export function runDocument(command: DocumentCommand): Output {
	try {
		const { session } = resolveProject(registryDirectory(), command.workspace).bind(true);
		const engine = createDocumentEngine(session);
		const stdout =
			command.action === 'read'
				? display(engine.read({ path: command.path }).content, true)
				: searchOutput(engine.search({ query: command.query }));
		return { code: 0, stdout, stderr: '' };
	} catch (error) {
		if (error instanceof RegistryError)
			return { code: 1, stdout: '', stderr: `${error.message}\n` };
		const message =
			command.action === 'read'
				? 'Cannot read document. Check the relative Markdown path, access and size limit.'
				: 'Cannot search documents. Check file access, encoding and size limits.';
		return { code: 1, stdout: '', stderr: `${message}\n` };
	}
}
