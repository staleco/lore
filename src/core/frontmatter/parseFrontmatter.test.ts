import { expect, it } from 'vitest';
import { parseFrontmatter } from './parseFrontmatter.ts';

it('retains quoted identifiers, a permissions list and nested navigation with CRLF', () => {
	const text = [
		'---',
		"number: '0006'",
		'title: "Fast: indexing"',
		'permissions:',
		'  - docs:view',
		'navigation:',
		'  section: engine',
		'status: accepted',
		'other: ignore',
		'---',
		'status: withdrawn',
	].join('\r\n');
	expect(parseFrontmatter(text)).toEqual({
		number: '0006',
		title: 'Fast: indexing',
		permissions: ['docs:view'],
		navigation: { section: 'engine' },
		status: 'accepted',
	});
});

it.each(['', '# Body\n---\ntitle: later\n---', '---\nstatus: incomplete'])(
	'ignores absent or incomplete headers: %s',
	(text) => expect(parseFrontmatter(text)).toEqual({}),
);
