import type { ProjectSession } from '../projects/projectSession.ts';
import { nextAdrNumber } from './decisions/lookup.ts';
import { auditDocuments } from './documents/audit.ts';
import { describeDocuments } from './documents/describe.ts';
import { editDocument, type EditOptions } from './documents/edit.ts';
import { listDocuments } from './documents/list.ts';
import { readBySelector } from './documents/read.ts';
import { searchDocuments } from './documents/search.ts';
import type { Filters, ReadOptions, SearchOptions } from './documents/types.ts';
import { write, type WriteOptions } from './documents/write.ts';

/** Bind all operations to one verified project. No request can select another root or mode. */
export function createDocumentEngine(session: ProjectSession) {
	return Object.freeze({
		describe: () => describeDocuments(session),
		audit: () => auditDocuments(session),
		list: (filters?: Filters) => listDocuments(session, filters),
		search: (options: SearchOptions) => searchDocuments(session, options),
		read: (options: ReadOptions) => readBySelector(session, options),
		nextAdrNumber: () => nextAdrNumber(session),
		edit: (options: EditOptions) => editDocument(session, options),
		write: (options: WriteOptions) => write(session, options),
	});
}
