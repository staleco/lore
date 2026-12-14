import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { syntheticProject } from '../../../tests/helpers/syntheticProject.ts';
import { CLIENT_BYTES, parseClientJson } from '../input.ts';
import { configuration } from './configuration.ts';

it('removes JSONC comments and trailing commas only outside strings', () => {
	const text = String.raw`{
		"url": "https://example.invalid//", // line
		/* block */ "a": ["quote \" /* value */", ",}", /* trailing */],
		"other": { "url": "//", },
	}`;
	expect(parseClientJson(Buffer.from(text), true)).toEqual({
		url: 'https://example.invalid//',
		a: ['quote " /* value */', ',}'],
		other: { url: '//' },
	});
	expect(() => parseClientJson(Buffer.from(text))).toThrow();
});

it.each([
	'{"a":1,"\\u0061":2}',
	'{"a":1/*x*/2}',
	'[,]',
	'[1,,]',
	'{,}',
	'/*',
	'["open]',
	'[] trailing',
	'['.repeat(65) + ']'.repeat(65),
])('rejects ambiguous or malformed JSONC: %s', (text) => {
	expect(() => parseClientJson(Buffer.from(text), true)).toThrow();
});

it('distinguishes missing, linked, invalid UTF-8 and oversized client files', () => {
	const { base } = syntheticProject();
	const file = join(base, 'client.json');
	expect(configuration(file).state).toBe('missing');
	writeFileSync(file, Buffer.from([0xff]));
	expect(configuration(file).state).toBe('invalid');
	writeFileSync(file, Buffer.alloc(CLIENT_BYTES + 1, 0x20));
	expect(configuration(file).state).toBe('invalid');
	const link = join(base, 'alias.json');
	symlinkSync(file, link);
	expect(configuration(link).state).toBe('unknown');
});
