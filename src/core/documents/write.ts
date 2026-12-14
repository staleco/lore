import { writeDocument } from '../../filesystem/writeFile.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';

/** Full-document writes create files unless overwrite consent is explicit. */
export interface WriteOptions {
	readonly path: string;
	readonly content: string;
	readonly overwrite?: boolean;
}

/** Forward only full-write consent, never caller-supplied edit snapshots. */
export function write(session: ProjectSession, options: WriteOptions) {
	return writeDocument(session, options.path, options.content, {
		overwrite: options.overwrite === true,
	});
}
