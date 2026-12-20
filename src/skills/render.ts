import type { describeDocuments } from '../core/documents/describe.ts';
import type { SkillDefinition } from './catalog.ts';
import type { ProgressEntry } from './progressTypes.ts';

export const MAX_FOCUS_LENGTH = 200;

export type ProjectDescription = ReturnType<typeof describeDocuments>;

function sanitizeInline(text: string): string {
	return text.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, '\uFFFD');
}

/** Render a concise tabular listing of Lore's built-in read-only developer enablement skills. */
export function renderSkillList(skills: readonly SkillDefinition[]): string {
	const width = Math.max(...skills.map((skill) => skill.name.length));
	return `${skills.map((skill) => `${skill.name.padEnd(width)}  ${skill.summary}`).join('\n')}\n`;
}

/** Render a bounded, sanitized project-context addendum derived strictly from describe() metadata. */
export function renderProjectContext(description: ProjectDescription): string {
	const adrLayout =
		description.adr.bucketSize === null ? 'flat' : `buckets of ${description.adr.bucketSize}`;
	const lines: string[] = [
		'## Bound project context (read-only)',
		'',
		`- Visible documents: ${description.totalDocs}`,
		`- ADR directory: \`${sanitizeInline(description.adr.directory)}\` (${description.adr.digits} digits, ${adrLayout})`,
	];

	if (description.categories.length > 0) {
		lines.push('- Categories:');
		for (const category of description.categories) {
			const desc = category.description ? ` — ${sanitizeInline(category.description)}` : '';
			lines.push(`  - \`${sanitizeInline(category.name)}\` (${category.docCount})${desc}`);
		}
	}

	if (description.conventions.length > 0) {
		lines.push('- Project conventions:');
		for (const convention of description.conventions) {
			lines.push(`  - ${sanitizeInline(convention)}`);
		}
	}

	return lines.join('\n');
}

/** Render compact, sanitized local learning progress when the developer has opted in. */
export function renderLearningProgress(entries: readonly ProgressEntry[]): string {
	const lines = [
		'## Saved learning progress (local, developer-owned)',
		'',
		'Use this local progress only to suggest where to resume or skip completed topics; never edit progress files directly.',
		'',
		...entries.map((entry) => {
			const date = entry.updatedAt.slice(0, 10);
			const notes = entry.notes ? `: ${sanitizeInline(entry.notes)}` : '';
			return `- \`${sanitizeInline(entry.topic)}\` — ${entry.status} (${date})${notes}`;
		}),
	];
	return lines.join('\n');
}

/** Render a portable read-only skill prompt, optionally followed by verified project metadata. */
export function renderSkill(
	skill: SkillDefinition,
	context?: ProjectDescription,
	focus?: string,
	progress?: readonly ProgressEntry[],
): string {
	const sections = [skill.body];
	const cleanFocus = focus !== undefined ? sanitizeInline(focus.trim()) : '';
	if (cleanFocus.length > 0) {
		sections.push(`## Requested focus\n\n- ${cleanFocus}`);
	}
	if (context) {
		sections.push(renderProjectContext(context));
	}
	if (skill.name === 'learn' && progress && progress.length > 0) {
		sections.push(renderLearningProgress(progress));
	}
	return `${sections.join('\n\n')}\n`;
}
