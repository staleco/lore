import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { SKILL_NAMES } from '../skills/catalog.ts';
import { PROGRESS_STATUSES } from '../skills/progressTypes.ts';
import { SKILL_TEMPLATE_FORMATS } from '../skills/templates.ts';
import { parseCommand } from './arguments.ts';
import { COMPLETION_SHELLS, completionArguments, runCompletion } from './completion.ts';
import { HELP } from './help.ts';
import { UsageError } from './options.ts';
import { run } from './run.ts';

function checkShell(bin: string, args: string[], input: string): string | undefined {
	const check = spawnSync(bin, args, {
		input,
		encoding: 'utf8',
		timeout: 5000,
		env: { PATH: process.env.PATH },
	});
	if (
		check.error &&
		'code' in check.error &&
		(check.error.code === 'ENOENT' || check.error.code === 'EPERM')
	) {
		return;
	}
	expect(check.status, `${bin} ${args.join(' ')} failed:\n${check.stderr}`).toBe(0);
	return check.stdout;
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

	it('keeps every shell completion aligned with help flags and documented tokens', () => {
		const flags = [...new Set(HELP.match(/--[a-z][a-z0-9-]*/g) ?? [])].sort();
		expect(flags.length).toBeGreaterThan(30);
		const tokens = [
			'add',
			'list',
			'show',
			'remove',
			'set',
			'read',
			'next',
			'template',
			'check',
			'progress',
			'record',
			'clear',
			'apply',
			'onboard',
			'opencode',
			'claude-code',
			'codex',
			'cursor',
			'explicit',
			'assisted',
			'zsh',
			'bash',
			'fish',
		];
		for (const shell of COMPLETION_SHELLS) {
			const script = runCompletion({ shell }).stdout;
			for (const flag of flags) {
				const present =
					script.includes(flag) || (shell === 'fish' && script.includes(`-l ${flag.slice(2)}`));
				expect(present, `${shell} missing ${flag}`).toBe(true);
			}
			for (const token of tokens) expect(script, `${shell} missing ${token}`).toContain(token);
		}
	});

	it.each(['bash', 'zsh'] as const)(
		'completes nested help paths and standalone --help in %s',
		(shell) => {
			const script = runCompletion({ shell }).stdout;
			const bash = `
complete_help() {
  COMP_WORDS=(lore "$@" "")
  COMP_CWORD=$(( \${#COMP_WORDS[@]} - 1 ))
  _lore_completions
  echo "\${COMPREPLY[*]}"
}`;
			// Capture candidates without loading an interactive zsh completion environment.
			const zsh = `
compdef() { :; }
compadd() { shift; echo "$*"; }
_values() { :; }
complete_help() {
  words=(lore "$@" "")
  CURRENT=\${#words}
  _lore
}`;
			const calls = `
complete_help help skill progress
complete_help skill progress clear
complete_help help project add
complete_help project add atlas
`;
			const args = shell === 'bash' ? ['--noprofile', '--norc'] : ['-f'];
			const output = checkShell(
				shell,
				args,
				`${shell === 'bash' ? bash : zsh}\n${script}\n${calls}`,
			);
			if (output === undefined) return;
			const [actions, flags, leaf, operand] = output.split('\n');
			expect(actions?.split(' ')).toEqual(['show', 'record', 'remove', 'clear']);
			expect(flags?.split(' ')).toContain('--help');
			expect(leaf ?? '').toBe('');
			expect(operand ?? '').not.toContain('--help');
		},
	);

	it('scopes fish help suggestions to exact paths', () => {
		const script = runCompletion({ shell: 'fish' }).stdout;
		expect(script).toContain(`"lore help skill progress"' -a 'show record remove clear'`);
		const help = script.split('\n').find((line) => line.includes(' -l help '));
		expect(help).toContain('"lore project add"');
		expect(help).toContain('"lore skill progress clear"');
		expect(script).toContain('not contains -- help (commandline -opc)[2]; and ');
	});

	it('produces syntactically valid scripts for available shells', () => {
		for (const shell of COMPLETION_SHELLS) {
			checkShell(shell, ['-n'], runCompletion({ shell }).stdout);
		}
	});
});
