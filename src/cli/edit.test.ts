import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { syntheticRegistry } from '../../tests/helpers/syntheticRegistry.ts';
import { addProject } from '../registry/projects.ts';
import { initializeRegistry, readRegistry } from '../registry/storage.ts';
import { parseEditorCommand, runEdit } from './edit.ts';
import { runRegistry } from './registry.ts';

it('parses quoted executables, flags and escaped spaces without a shell', () => {
	expect(parseEditorCommand('nano')).toEqual({ command: 'nano', args: [] });
	expect(parseEditorCommand('code --wait --new-window')).toEqual({
		command: 'code',
		args: ['--wait', '--new-window'],
	});
	expect(
		parseEditorCommand('"/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" -w'),
	).toEqual({
		command: '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code',
		args: ['-w'],
	});
	expect(parseEditorCommand('\'my editor\' --title="a \\"quoted\\" b"')).toEqual({
		command: 'my editor',
		args: ['--title=a "quoted" b'],
	});
	expect(parseEditorCommand('/path/with\\ space/editor --wait')).toEqual({
		command: '/path/with space/editor',
		args: ['--wait'],
	});
});

it.each(['', '   ', '"" --wait', 'code "unclosed', "code 'unclosed", 'code \\', 'code\0--wait'])(
	'rejects malformed editor command %j',
	(raw) => {
		expect(() => parseEditorCommand(raw)).toThrow('Invalid VISUAL or EDITOR');
	},
);

it('refuses non-interactive runs and missing editor config without touching the registry', () => {
	const { directory, file, lock } = syntheticRegistry();
	initializeRegistry(directory);
	const before = statSync(file).ino;
	const result = runEdit({ directory, interactive: false, env: { EDITOR: 'nano' } });
	expect(result).toMatchObject({ code: 1, stdout: '' });
	expect(result.stderr).toContain('Interactive terminal required');
	expect(runRegistry({ action: 'edit' }, directory)).toMatchObject({ code: 1, stdout: '' });
	const missingEditor = runEdit({
		directory,
		interactive: true,
		env: { VISUAL: '  ', EDITOR: '' },
	});
	expect(missingEditor).toMatchObject({ code: 1, stdout: '' });
	expect(missingEditor.stderr).toContain('VISUAL or EDITOR');
	expect(existsSync(lock)).toBe(false);
	expect(statSync(file).ino).toBe(before);
});

it('stages a private 0700 dir and 0600 copy, publishes atomically and cleans up temp files', () => {
	const { directory, file, lock } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	let stagedDir = '';
	const result = runEdit({
		directory,
		editor(tempFile) {
			stagedDir = dirname(tempFile);
			expect(statSync(stagedDir).mode & 0o777).toBe(0o700);
			expect(statSync(tempFile).mode & 0o777).toBe(0o600);
			expect(existsSync(lock)).toBe(false);
			const parsed = JSON.parse(readFileSync(tempFile, 'utf8')) as {
				projects: Array<{ readOnly: boolean }>;
			};
			const first = parsed.projects[0];
			if (!first) throw new Error('missing project');
			first.readOnly = false;
			writeFileSync(tempFile, `${JSON.stringify(parsed, null, 2)}\n`);
			chmodSync(tempFile, 0o644);
		},
	});
	expect(result).toEqual({ code: 0, stdout: 'Registry updated.\n', stderr: '' });
	expect(existsSync(stagedDir)).toBe(false);
	expect(statSync(file).mode & 0o777).toBe(0o600);
	expect(readRegistry(directory).projects[0]?.readOnly).toBe(false);
});

it('preserves file identity on no-op and cleans up temp directory on schema errors or aborts', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const originalInode = statSync(file).ino;
	const originalBytes = readFileSync(file);

	let noopDir = '';
	const noop = runEdit({
		directory,
		editor(tempFile) {
			noopDir = dirname(tempFile);
		},
	});
	expect(noop).toEqual({ code: 0, stdout: 'Registry unchanged.\n', stderr: '' });
	expect(existsSync(noopDir)).toBe(false);
	expect(statSync(file).ino).toBe(originalInode);

	let invalidDir = '';
	const invalid = runEdit({
		directory,
		editor(tempFile) {
			invalidDir = dirname(tempFile);
			writeFileSync(
				tempFile,
				'{"schemaVersion":1,"projects":[],"repositories":[{"path":"/a","projectId":"x"}]}',
			);
		},
	});
	expect(invalid).toMatchObject({ code: 1, stdout: '' });
	expect(invalid.stderr).toContain('Invalid registry');
	expect(invalid.stderr).not.toContain(directory);
	expect(existsSync(invalidDir)).toBe(false);
	expect(readFileSync(file)).toEqual(originalBytes);

	let abortDir = '';
	const aborted = runEdit({
		directory,
		editor(tempFile) {
			abortDir = dirname(tempFile);
			throw new Error('aborted');
		},
	});
	expect(aborted).toMatchObject({ code: 1, stdout: '' });
	expect(aborted.stderr).toContain('Registry unchanged');
	expect(existsSync(abortDir)).toBe(false);
	expect(readFileSync(file)).toEqual(originalBytes);
});

it('spawns VISUAL over EDITOR with shell: false and aborts cleanly on non-zero exit', () => {
	const { directory, file } = syntheticRegistry();
	const atlas = syntheticProject();
	initializeRegistry(directory);
	addProject(directory, { id: 'atlas', policyPath: atlas.policyPath });
	const node = JSON.stringify(process.execPath);

	const abort = runEdit({
		directory,
		interactive: true,
		env: { VISUAL: `${node} -e "process.exit(1)"`, EDITOR: `${node} -e "process.exit(0)"` },
	});
	expect(abort).toMatchObject({ code: 1, stdout: '' });
	expect(abort.stderr).toContain('Registry unchanged');
	expect(readRegistry(directory).projects[0]?.readOnly).toBe(true);

	const script =
		'const fs=require("node:fs");const p=process.argv[1];const d=JSON.parse(fs.readFileSync(p,"utf8"));d.projects[0].readOnly=false;fs.writeFileSync(p,JSON.stringify(d));';
	const updated = runEdit({
		directory,
		interactive: true,
		env: { VISUAL: `${node} -e '${script}'`, EDITOR: 'nonexistent-editor' },
	});
	expect(updated).toEqual({ code: 0, stdout: 'Registry updated.\n', stderr: '' });
	expect(statSync(file).mode & 0o777).toBe(0o600);
	expect(readRegistry(directory).projects[0]?.readOnly).toBe(false);
});
