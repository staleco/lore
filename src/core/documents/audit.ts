import { posix } from 'node:path';
import { documentPaths } from '../../filesystem/confinement.ts';
import { isMarkdown } from '../../filesystem/paths.ts';
import { readDocument } from '../../filesystem/readFile.ts';
import type { ProjectSession } from '../../projects/projectSession.ts';
import { decisionNumber } from '../decisions/numbering.ts';
import { parseFrontmatter } from '../frontmatter/parseFrontmatter.ts';

export const MAX_AUDIT_FINDINGS = 500;

export type AuditSeverity = 'error' | 'warning';

export type AuditCode =
	| 'document-unreadable'
	| 'unclosed-frontmatter'
	| 'broken-link'
	| 'external-relative-link'
	| 'duplicate-adr-number'
	| 'adr-frontmatter-mismatch'
	| 'adr-missing-metadata';

export interface AuditFinding {
	readonly severity: AuditSeverity;
	readonly code: AuditCode;
	readonly path: string;
	readonly line?: number;
	readonly target?: string;
	readonly message: string;
}

export interface AuditResult {
	readonly ok: boolean;
	readonly totalDocs: number;
	readonly findings: readonly AuditFinding[];
	readonly truncated: boolean;
	readonly totals: {
		readonly errors: number;
		readonly warnings: number;
	};
}

interface Collector {
	add(finding: AuditFinding): void;
	finish(totalDocs: number): AuditResult;
}

function createCollector(limit: number): Collector {
	const findings: AuditFinding[] = [];
	let errors = 0;
	let warnings = 0;
	let truncated = false;
	return {
		add(finding) {
			if (finding.severity === 'error') errors++;
			else warnings++;
			if (findings.length < limit) {
				findings.push(finding);
			} else {
				truncated = true;
			}
		},
		finish(totalDocs) {
			return {
				ok: errors === 0,
				totalDocs,
				findings,
				truncated,
				totals: { errors, warnings },
			};
		},
	};
}

function frontmatterBounds(lines: readonly string[]): {
	readonly bodyStart: number;
	readonly unclosed: boolean;
} {
	if (lines[0]?.trim() !== '---') return { bodyStart: 0, unclosed: false };
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === '---') {
			return { bodyStart: i + 1, unclosed: false };
		}
	}
	return { bodyStart: lines.length, unclosed: true };
}

function stripInlineCode(line: string): string {
	return line.replace(/(`+)[^`]*?\1/g, '');
}

function parseLinkTarget(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (!trimmed) return undefined;
	const stripped = trimmed.startsWith('<')
		? trimmed.slice(1, trimmed.indexOf('>') > 0 ? trimmed.indexOf('>') : trimmed.length)
		: (trimmed.split(/\s+/)[0] ?? '');
	const withoutHash = stripped.split('#')[0]?.split('?')[0]?.trim() ?? '';
	if (
		!withoutHash ||
		withoutHash.startsWith('/') ||
		/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(withoutHash)
	) {
		return undefined;
	}
	return withoutHash;
}

function safeDecode(target: string): string {
	try {
		return decodeURIComponent(target);
	} catch {
		return target;
	}
}

function checkLinks(
	session: ProjectSession,
	path: string,
	lines: readonly string[],
	bodyStart: number,
	visibleSet: ReadonlySet<string>,
	collector: Collector,
): void {
	let fenceChar = '';
	let fenceLen = 0;
	const sourceDir = posix.dirname(path);

	for (let i = bodyStart; i < lines.length; i++) {
		const line = lines[i] ?? '';
		const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
		if (fenceMatch?.[1]) {
			const marker = fenceMatch[1];
			if (!fenceChar) {
				fenceChar = marker[0] ?? '';
				fenceLen = marker.length;
				continue;
			}
			if (
				marker[0] === fenceChar &&
				marker.length >= fenceLen &&
				/^\s*(`{3,}|~{3,})\s*$/.test(line)
			) {
				fenceChar = '';
				fenceLen = 0;
				continue;
			}
		}
		if (fenceChar) continue;

		const scrubbed = stripInlineCode(line);
		for (const match of scrubbed.matchAll(/(!?)\[[^\]]*\]\(([^)]+)\)/g)) {
			if (match[1] === '!') continue;
			const raw = match[2] ?? '';
			const target = parseLinkTarget(raw);
			if (!target) continue;
			const decoded = safeDecode(target);
			const isDirLink = decoded.endsWith('/');
			const resolved = posix.normalize(
				sourceDir === '.' ? decoded : posix.join(sourceDir, decoded),
			);

			if (resolved === '..' || resolved.startsWith('../')) {
				collector.add({
					severity: 'warning',
					code: 'external-relative-link',
					path,
					line: i + 1,
					target,
					message:
						'Relative link resolves outside docsRoot and cannot be verified under confinement.',
				});
				continue;
			}

			if (isDirLink) {
				const cleanDir = resolved.replace(/\/+$/, '');
				const readme = !cleanDir || cleanDir === '.' ? 'README.md' : `${cleanDir}/README.md`;
				if (!visibleSet.has(readme)) {
					collector.add({
						severity: 'error',
						code: 'broken-link',
						path,
						line: i + 1,
						target,
						message: `Broken internal directory link (expected ${readme}).`,
					});
				}
				continue;
			}

			if (isMarkdown(resolved, session.policy) && !visibleSet.has(resolved)) {
				collector.add({
					severity: 'error',
					code: 'broken-link',
					path,
					line: i + 1,
					target,
					message: `Broken internal Markdown link to "${resolved}".`,
				});
			}
		}
	}
}

function checkAdrMetadata(
	session: ProjectSession,
	path: string,
	adrNum: number,
	content: string,
	collector: Collector,
): void {
	const frontmatter = parseFrontmatter(content);
	const padded = String(adrNum).padStart(session.policy.adr.digits, '0');
	if (frontmatter.number !== undefined) {
		if (!/^\d+$/.test(frontmatter.number) || Number(frontmatter.number) !== adrNum) {
			collector.add({
				severity: 'error',
				code: 'adr-frontmatter-mismatch',
				path,
				message: `Frontmatter number "${frontmatter.number}" does not match filename prefix ${padded}.`,
			});
		}
	}
	const missing: string[] = [];
	if (!frontmatter.title) missing.push('title');
	if (!frontmatter.status) missing.push('status');
	if (missing.length) {
		collector.add({
			severity: 'warning',
			code: 'adr-missing-metadata',
			path,
			message: `ADR frontmatter missing ${missing.join(' and ')}.`,
		});
	}
}

/** Audit all visible Markdown documents strictly inside docsRoot without mutating disk. */
export function auditDocuments(
	session: ProjectSession,
	maxFindings = MAX_AUDIT_FINDINGS,
): AuditResult {
	const paths = [...documentPaths(session)];
	const visibleSet = new Set(paths);
	const collector = createCollector(maxFindings);
	const seenAdrs = new Map<number, string>();

	for (const path of paths) {
		const adrNum = decisionNumber(path, session.policy.adr);
		if (adrNum !== undefined) {
			const existing = seenAdrs.get(adrNum);
			if (existing !== undefined) {
				const padded = String(adrNum).padStart(session.policy.adr.digits, '0');
				collector.add({
					severity: 'error',
					code: 'duplicate-adr-number',
					path,
					message: `Duplicate ADR number ${padded} (conflicts with ${existing}).`,
				});
			} else {
				seenAdrs.set(adrNum, path);
			}
		}

		let content: string;
		try {
			content = readDocument(session, path).content;
		} catch (error) {
			collector.add({
				severity: 'error',
				code: 'document-unreadable',
				path,
				message:
					error instanceof Error ? error.message : 'Document cannot be read under project policy.',
			});
			continue;
		}

		const normalized = content.replace(/\r\n/g, '\n');
		const lines = normalized.split('\n');
		const { bodyStart, unclosed } = frontmatterBounds(lines);
		if (unclosed) {
			collector.add({
				severity: 'error',
				code: 'unclosed-frontmatter',
				path,
				line: 1,
				message: 'Frontmatter starts with --- on line 1 but has no closing --- delimiter.',
			});
			continue;
		}

		if (adrNum !== undefined) {
			checkAdrMetadata(session, path, adrNum, normalized, collector);
		}
		checkLinks(session, path, lines, bodyStart, visibleSet, collector);
	}

	return collector.finish(paths.length);
}
