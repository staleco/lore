import { constants } from 'node:buffer';
import type { AdrPolicy, Limits, Policy } from './types.ts';

// Leave room for the end of a bucket and the next number in safe integer arithmetic.
const MAX_ADR_DIGITS = 15;
const MARKDOWN = '.md';

function invalid(field: string): never {
	throw new Error(`Invalid policy field: ${field}.`);
}

function record(value: unknown, field: string): Record<string, unknown> {
	if (typeof value !== 'object' || !value || Array.isArray(value)) invalid(field);
	return value as Record<string, unknown>;
}

function text(value: unknown, field: string): string {
	if (typeof value !== 'string' || !value.trim() || value.includes('\0')) invalid(field);
	return value.trim();
}

function strings(value: unknown, field: string): readonly string[] {
	if (!Array.isArray(value)) invalid(field);
	return Object.freeze(value.map((item: unknown) => text(item, field)));
}

function integer(value: unknown, field: string, max = Number.MAX_SAFE_INTEGER): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
		invalid(field);
	}
	return value;
}

function parseLimits(value: unknown): Limits {
	const raw = record(value, 'limits');
	const maxListLimit = integer(raw.maxListLimit, 'maxListLimit');
	const maxSearchLimit = integer(raw.maxSearchLimit, 'maxSearchLimit');
	const maxMatchesPerFile = integer(raw.maxMatchesPerFile, 'maxMatchesPerFile');
	return Object.freeze({
		maxListLimit,
		maxSearchLimit,
		maxMatchesPerFile,
		defaultListLimit: integer(raw.defaultListLimit, 'defaultListLimit', maxListLimit),
		defaultSearchLimit: integer(raw.defaultSearchLimit, 'defaultSearchLimit', maxSearchLimit),
		defaultMatchesPerFile: integer(
			raw.defaultMatchesPerFile,
			'defaultMatchesPerFile',
			maxMatchesPerFile,
		),
		maxDocBytes: integer(raw.maxDocBytes, 'maxDocBytes', constants.MAX_STRING_LENGTH),
		maxLineSnippetChars: integer(raw.maxLineSnippetChars, 'maxLineSnippetChars'),
	});
}

function parseAdr(value: unknown): AdrPolicy {
	const raw = record(value, 'adr');
	const directory = text(raw.directory, 'adr.directory');
	if (directory.startsWith('.') || /[/\\:]/.test(directory)) invalid('adr.directory');
	const digits = integer(raw.digits, 'adr.digits', MAX_ADR_DIGITS);
	if (raw.bucketSize === null) {
		if (raw.firstBucketStartsAtZero !== undefined) invalid('adr.firstBucketStartsAtZero');
		return Object.freeze({ directory, digits, bucketSize: null });
	}
	if (typeof raw.firstBucketStartsAtZero !== 'boolean') invalid('adr.firstBucketStartsAtZero');
	return Object.freeze({
		directory,
		digits,
		firstBucketStartsAtZero: raw.firstBucketStartsAtZero,
		bucketSize: integer(raw.bucketSize, 'adr.bucketSize', 10 ** MAX_ADR_DIGITS),
	});
}

function exclusions(value: unknown): readonly string[] {
	const paths = strings(value, 'excludedPaths').map((path) => path.replace(/\/+$/, ''));
	for (const path of paths) {
		if (
			path.includes('\\') ||
			path.split('/').some((part) => !part || part === '..' || part === '.')
		) {
			invalid('excludedPaths');
		}
	}
	return Object.freeze(paths);
}

/** Validate a decoded JSON policy and detach every nested value from its mutable input. */
export function validatePolicy(value: unknown): { docsRoot: string; policy: Policy } {
	const raw = record(value, 'root');
	const extensions = strings(raw.allowedExtensions, 'allowedExtensions');
	if (!extensions.length || extensions.some((ext) => ext.toLowerCase() !== MARKDOWN)) {
		invalid('allowedExtensions');
	}
	const categories = Object.entries(record(raw.categories, 'categories'));
	const descriptions = Object.fromEntries(
		categories.map(([key, description]) => [key, text(description, 'categories')]),
	);
	return {
		docsRoot: text(raw.docsRoot, 'docsRoot'),
		policy: Object.freeze({
			allowedExtensions: Object.freeze([MARKDOWN]),
			excludedPaths: exclusions(raw.excludedPaths),
			limits: parseLimits(raw.limits),
			adr: parseAdr(raw.adr),
			categoryDescriptions: Object.freeze(descriptions),
			conventions: strings(raw.conventions, 'conventions'),
		}),
	};
}
