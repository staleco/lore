import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { SKILL_NAMES } from '../skills/catalog.ts';
import { PROGRESS_STATUSES } from '../skills/progressTypes.ts';
import { SKILL_TEMPLATE_FORMATS } from '../skills/templates.ts';
import { parseCommand } from './arguments.ts';
import { COMPLETION_SHELLS, completionArguments, runCompletion } from './completion.ts';
import { UsageError } from './options.ts';
import { run } from './run.ts';

function checkShellSyntax(bin: 'bash' | 'zsh', script: string): void {
	const check = spawnSync(bin, ['-n'], { input: script, encoding: 'utf8' });
	if (
		check.error &&
		'code' in check.error &&
		(check.error.code === 'ENOENT' || check.error.code === 'EPERM')
	) {
		return;
	}
	expect(check.status, `${bin} -n failed:\n${check.stderr}`).toBe(0);
}

describe('lore completion', () => {
	it('parses supported shells and rejects missing, unknown, extra, or flag arguments', () => {
		for (const shell of COMPLETION_SHELLS) {
			expect(completionArguments([shell])).toEqual({ shell });
			expect(parseCommand(['completion', shell])).toEqual({
				name: 'completion',
				command: { shell },
			});
		}

		for (const bad of [[], ['powershell'], ['zsh', 'bash'], ['--json'], ['zsh', '--json']]) {
			expect(() => completionArguments(bad), bad.join(' ')).toThrow(UsageError);
		}
	});

	it('renders static read-only completions covering commands and synced enums for all shells', async () => {
		for (const shell of COMPLETION_SHELLS) {
			const out = await run(['completion', shell], Readable.from([]), new AbortController().signal);
			expect(out.code).toBe(0);
			expect(out.stderr).toBe('');
			expect(out.stdout).not.toContain('\x1b[');

			for (const token of [
				'version',
				'project',
				'docs',
				'policy',
				'skill',
				'tui',
				'status',
				'doctor',
				'completion',
				...SKILL_NAMES,
				...SKILL_TEMPLATE_FORMATS,
				...PROGRESS_STATUSES,
				'opencode',
				'claude-code',
				'antigravity',
				'vscode',
			]) {
				expect(out.stdout, `${shell} missing ${token}`).toContain(token);
			}
		}

		expect(runCompletion({ shell: 'zsh' }).stdout).toContain('#compdef lore');
		expect(runCompletion({ shell: 'bash' }).stdout).toContain('complete -F _lore_completions lore');
		expect(runCompletion({ shell: 'fish' }).stdout).toContain(
			"complete -c lore -f -n '__fish_use_subcommand'",
		);
	});

	it('produces syntactically valid bash and zsh scripts', () => {
		checkShellSyntax('bash', runCompletion({ shell: 'bash' }).stdout);
		checkShellSyntax('zsh', runCompletion({ shell: 'zsh' }).stdout);
	});
});
