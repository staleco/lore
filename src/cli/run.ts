import type { Readable } from 'node:stream';
import { collectStatus } from '../diagnostics/status.ts';
import { type Capture, measurement, record } from '../telemetry/events.ts';
import { SERVER_INFO } from '../version.ts';
import { type Command, parseCommand } from './arguments.ts';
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
import { managesTelemetry, runTelemetry } from './telemetry.ts';
import { runTui } from './tui.ts';

async function execute(
	command: Command,
	stdin: Readable,
	signal: AbortSignal,
	capture?: Capture,
): Promise<Output> {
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
	if (command.name === 'telemetry') return runTelemetry(command.action);
	if (command.name === 'registry') return runRegistry(command.command, undefined, capture);
	if (command.name === 'discover') return runDiscover(command.command, { stdin, signal, capture });
	if (command.name === 'client') return runClient(command.command);
	if (command.name === 'document') return runDocument(command.command);
	if (command.name === 'docs') return runDocs(command.command);
	if (command.name === 'policy') return runPolicy(command.command);
	if (command.name === 'skill') return runSkill(command.command);
	if (command.name === 'tui') return runTui(command.command, { capture });
	const report = await collectStatus(command.target, stdin, signal);
	return render(command.name, report, command.json);
}

/** Report parsed labels only. Never pass argv, stdin, output or errors to analytics. */
export async function run(
	argv: readonly string[],
	stdin: Readable,
	signal: AbortSignal,
	collector?: Capture,
): Promise<Output> {
	const capture = managesTelemetry(argv) ? undefined : collector;
	const start = performance.now();
	try {
		const command = parseCommand(argv);
		const result = await execute(command, stdin, signal, capture);
		if (!capture) return result;
		record(capture, {
			event: 'lore_command_executed',
			interface: 'cli',
			command: command.name,
			...('command' in command &&
				'action' in command.command && { action: command.command.action }),
			...measurement(start, result.code !== 0),
		});
		if (result.code !== 0) {
			record(capture, { event: 'lore_operation_failed', interface: 'cli', category: 'command' });
		} else if (command.name === 'skill' && 'skill' in command.command) {
			record(capture, { event: 'lore_skill_used', interface: 'cli', skill: command.command.skill });
		}
		return result;
	} catch (error) {
		record(capture, {
			event: 'lore_operation_failed',
			interface: 'cli',
			category: error instanceof UsageError ? 'usage' : 'internal',
		});
		if (error instanceof UsageError) {
			return { code: 2, stdout: '', stderr: `${error.message} See lore --help.\n` };
		}
		const message = signal.aborted
			? 'Diagnostics interrupted.'
			: 'Diagnostics failed. Check the local installation.';
		return { code: 1, stdout: '', stderr: `${message}\n` };
	}
}
