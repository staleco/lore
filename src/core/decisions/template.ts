import type { nextAdrNumber } from './lookup.ts';

export const MAX_ADR_TITLE_LENGTH = 160;
export const MAX_ADR_SLUG_LENGTH = 64;

const VALID_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UNSAFE_INLINE = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;
const SAFE_PLAIN_YAML = /^[A-Za-z0-9][A-Za-z0-9 .,/()_-]*$/;

export interface AdrTemplateOptions {
	readonly title: string;
	readonly slug?: string;
	readonly status?: string;
	readonly date?: string;
}

export interface RenderedAdrTemplate {
	readonly number: string;
	readonly slug: string;
	readonly suggestedPath: string;
	readonly bucketDirectory: string | null;
	readonly title: string;
	readonly date: string;
	readonly status: string;
	readonly content: string;
}

/** Validate a user-supplied kebab-case ADR slug. */
export function validateAdrSlug(raw: string): string {
	const slug = raw.trim();
	if (slug.length === 0 || slug.length > MAX_ADR_SLUG_LENGTH || !VALID_SLUG.test(slug)) {
		throw new Error(
			`Use a lowercase ASCII kebab-case --slug (1-${MAX_ADR_SLUG_LENGTH} characters).`,
		);
	}
	return slug;
}

/** Derive a lowercase ASCII kebab-case slug from an ADR title. */
export function slugifyAdrTitle(title: string): string {
	const slug = title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, MAX_ADR_SLUG_LENGTH)
		.replace(/-+$/g, '');
	if (!slug || !VALID_SLUG.test(slug)) {
		throw new Error('Could not derive an ASCII slug from TITLE. Supply --slug explicitly.');
	}
	return slug;
}

/** Validate a single-line ADR title without control characters. */
export function validateAdrTitle(raw: string): string {
	const title = raw.trim();
	if (title.length === 0 || title.length > MAX_ADR_TITLE_LENGTH || UNSAFE_INLINE.test(title)) {
		throw new Error(
			`Supply a single-line ADR title (1-${MAX_ADR_TITLE_LENGTH} printable characters).`,
		);
	}
	return title;
}

function yamlValue(text: string): string {
	return SAFE_PLAIN_YAML.test(text) ? text : JSON.stringify(text);
}

/** Render a read-only, policy-compliant ADR Markdown scaffold without touching disk. */
export function renderAdrTemplate(
	preview: ReturnType<typeof nextAdrNumber>,
	options: AdrTemplateOptions,
): RenderedAdrTemplate {
	const title = validateAdrTitle(options.title);
	const slug = options.slug !== undefined ? validateAdrSlug(options.slug) : slugifyAdrTitle(title);
	const status = (options.status ?? 'proposed').trim();
	const date = options.date ?? new Date().toISOString().slice(0, 10);
	const suggestedPath = `${preview.suggestedPathPrefix}${slug}.md`;

	const content = [
		'---',
		`number: '${preview.nextNumber}'`,
		`title: ${yamlValue(title)}`,
		`date: '${date}'`,
		`status: ${yamlValue(status)}`,
		'---',
		'',
		`# ${title}`,
		'',
		'## Context',
		'',
		'Describe the problem, constraints, and forces driving this decision.',
		'',
		'## Decision',
		'',
		'State the chosen approach and its explicit boundaries.',
		'',
		'## Alternatives considered',
		'',
		'- Alternative A: summarize trade-offs and why it was not selected.',
		'',
		'## Consequences',
		'',
		'- Document follow-up work, migration notes, and verification criteria.',
		'',
	].join('\n');

	return {
		number: preview.nextNumber,
		slug,
		suggestedPath,
		bucketDirectory: preview.bucketDirectory,
		title,
		date,
		status,
		content,
	};
}
