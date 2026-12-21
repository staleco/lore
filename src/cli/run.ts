import type { Readable } from 'node:stream';
import { collectStatus } from '../diagnostics/status.ts';
import { SERVER_INFO } from '../version.ts';
import { parseCommand } from './arguments.ts';
import { runClient } from './client.ts';
import { runCompletion } from './completion.ts';
import { runDiscover } from './discover.ts';
import { runDocs } from './docsCheck.ts';
import { runDocument } from './documents.ts';
import { renderHelp } from './help.ts';
import { UsageError } from './options.ts';
import { formatJson, render, type Output } from './output.ts';
import { runPolicy } from './policy.ts';
import { runRegistry } from './registry.ts';
import { runSkill } from './skill.ts';
import { runTui } from './tui.ts';

/** Keep version and help independent of project, platform and stdin availability. */
export async function run(
	argv: readonly string[],
	stdin: Readable,
	signal: AbortSignal,
): Promise<Output> {
	try {
		const command = parseCommand(argv);
		if (command.name === 'help')
			return { code: 0, stdout: `${renderHelp(command.topic)}\n`, stderr: '' };
		if (command.name === 'completion') return runCompletion(command.command);
		if (command.name === 'version') {
			return {
				code: 0,
				stdout: command.json
					? formatJson({ name: SERVER_INFO.name, version: SERVER_INFO.version })
					: `${SERVER_INFO.name} ${SERVER_INFO.version}\n`,
				stderr: '',
			};
		}
		signal.throwIfAborted();
		if (command.name === 'registry') return runRegistry(command.command);
		if (command.name === 'discover') return await runDiscover(command.command, { stdin, signal });
		if (command.name === 'client') return runClient(command.command);
		if (command.name === 'document') return runDocument(command.command);
		if (command.name === 'docs') return runDocs(command.command);
		if (command.name === 'policy') return runPolicy(command.command);
		if (command.name === 'skill') return runSkill(command.command);
		if (command.name === 'tui') return await runTui(command.command);
		const report = await collectStatus(command.target, stdin, signal);
		return render(command.name, report, command.json);
	} catch (error) {
		if (error instanceof UsageError) {
			return { code: 2, stdout: '', stderr: `${error.message} See lore --help.\n` };
		}
		const message = signal.aborted
			? 'Diagnostics interrupted.'
			: 'Diagnostics failed. Check the local installation.';
		return { code: 1, stdout: '', stderr: `${message}\n` };
	}
}
