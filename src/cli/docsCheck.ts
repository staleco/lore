import { isAbsolute } from 'node:path';
import { createDocumentEngine } from '../core/documentEngine.ts';
import type { AuditResult } from '../core/documents/audit.ts';
import type { ProjectSession } from '../projects/projectSession.ts';
import { resolveProject } from '../projects/resolveProject.ts';
import { type BindingProblem, checkSession } from '../projects/verifyBinding.ts';
import { bindRegisteredProject, findProject } from '../registry/bindings.ts';
import { RegistryError } from '../registry/errors.ts';
import { registryDirectory } from '../registry/location.ts';
import { readRegistry } from '../registry/storage.ts';
import { workspacePath } from './documentArguments.ts';
import { flags, UsageError } from './options.ts';
import { formatJson, type Output } from './output.ts';
import { projectId } from './registryArguments.ts';

const CHECK_OPTIONS = {
	workspace: { type: 'string' },
	project: { type: 'string' },
	config: { type: 'string' },
	root: { type: 'string' },
	'errors-only': { type: 'boolean' },
	json: { type: 'boolean' },
} as const;

type DocsTarget =
	| { readonly workspace: string }
	| { readonly project: string }
	| { readonly config: string; readonly root?: string };

export type DocsCommand = DocsTarget & {
	readonly action: 'check';
	readonly errorsOnly?: true;
	readonly json?: true;
};

function display(text: string): string {
	return text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, '\uFFFD');
}

function absoluteOption(value: string, flag: '--config' | '--root'): string {
	if (!value || !isAbsolute(value) || value.includes('\0')) {
		throw new UsageError(`Use an absolute path for ${flag}.`);
	}
	return value;
}

/** Validate `lore docs check` flags before binding any project or reading documents. */
export function docsArguments(args: string[]): DocsCommand {
	const [sub, ...rest] = args;
	if (sub !== 'check') {
		throw new UsageError('Use lore docs check with --workspace, --project or --config.');
	}
	const values = flags(rest, CHECK_OPTIONS);
	if (values.root !== undefined && values.config === undefined) {
		throw new UsageError('--root requires --config.');
	}
	const selectors = [values.workspace, values.project, values.config].filter(
		(v) => v !== undefined,
	).length;
	if (selectors !== 1) {
		throw new UsageError('Choose exactly one of --workspace PATH, --project ID or --config PATH.');
	}
	const extraFlags = {
		...(values['errors-only'] && { errorsOnly: true as const }),
		...(values.json && { json: true as const }),
	};
	if (values.workspace !== undefined) {
		return { action: 'check', workspace: workspacePath(values.workspace), ...extraFlags };
	}
	if (values.project !== undefined) {
		return { action: 'check', project: projectId(values.project), ...extraFlags };
	}
	return {
		action: 'check',
		config: absoluteOption(values.config ?? '', '--config'),
		...(values.root !== undefined && { root: absoluteOption(values.root, '--root') }),
		...extraFlags,
	};
}

function bindingProblemMessage(problem: BindingProblem): string {
	switch (problem) {
		case 'missing policy':
			return 'Policy file not found or unreadable. Check the --config path.';
		case 'oversized policy':
			return 'Policy file exceeds the 1 MiB size limit.';
		case 'invalid policy':
			return 'Policy file failed validation. Check JSON syntax, required fields and docsRoot confinement.';
		case 'conflicting root':
			return 'Documentation root does not match --root.';
		case 'unavailable root':
			return 'Documentation root directory is unavailable. Check docsRoot in the policy.';
	}
}

function bindAuditSession(command: DocsCommand): ProjectSession | string {
	if ('config' in command) {
		const checked = checkSession(
			{
				policyPath: command.config,
				...(command.root !== undefined && { docsRoot: command.root }),
			},
			true,
		);
		if (checked.state !== 'verified') return bindingProblemMessage(checked.state);
		return checked.session;
	}
	const directory = registryDirectory();
	if ('workspace' in command) {
		return resolveProject(directory, command.workspace).bind(true).session;
	}
	const project = findProject(readRegistry(directory), command.project);
	return bindRegisteredProject(directory, project, true).session;
}

function formatAuditText(report: AuditResult): string {
	const lines = [
		`Docs check: ${report.ok ? 'verified' : 'failed'}`,
		`Documents: ${report.totalDocs}`,
		`Errors: ${report.totals.errors}`,
		`Warnings: ${report.totals.warnings}`,
	];
	if (report.findings.length > 0) {
		lines.push('');
		for (const finding of report.findings) {
			const tag = finding.severity === 'error' ? 'FAIL' : 'WARN';
			const location =
				finding.line !== undefined
					? `${display(finding.path)}:${finding.line}`
					: display(finding.path);
			lines.push(`${tag}  ${location} [${finding.code}] ${display(finding.message)}`);
		}
		if (report.truncated) {
			const total = report.totals.errors + report.totals.warnings;
			lines.push(`Showing ${report.findings.length} of ${total} findings.`);
		}
	}
	return `${lines.join('\n')}\n`;
}

/** Run a strictly read-only, confined documentation audit on one project. */
export function runDocs(command: DocsCommand): Output {
	try {
		const sessionOrError = bindAuditSession(command);
		if (typeof sessionOrError === 'string') {
			return { code: 1, stdout: '', stderr: `${sessionOrError}\n` };
		}
		const rawReport = createDocumentEngine(sessionOrError).audit();
		const report: AuditResult = command.errorsOnly
			? {
					...rawReport,
					findings: rawReport.findings.filter((f) => f.severity === 'error'),
				}
			: rawReport;
		const code = report.ok ? 0 : 1;
		const stderr = report.ok ? '' : `Documentation check found ${report.totals.errors} error(s).\n`;
		const stdout = command.json ? formatJson(report) : formatAuditText(report);
		return { code, stdout, stderr };
	} catch (error) {
		if (error instanceof RegistryError) {
			return { code: 1, stdout: '', stderr: `${error.message}\n` };
		}
		return {
			code: 1,
			stdout: '',
			stderr: 'Cannot audit documentation. Check project binding and directory access.\n',
		};
	}
}
