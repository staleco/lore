import { expect, it } from 'vitest';
import { MAX_REGISTRY_BYTES } from './types.ts';
import { decodeRegistry, encodeRegistry, validateRegistry, validId } from './validation.ts';

const directory = '/example/config/lore';
const atlas = { id: 'atlas', policyPath: '/atlas/policy', docsRoot: '/atlas/docs', readOnly: true };
const link = { path: '/app', projectId: 'atlas' };
const registry = { schemaVersion: 1, projects: [atlas], repositories: [link] } as const;

it('accepts bounded lowercase IDs and rejects unsafe or ambiguous spellings', () => {
	for (const id of ['a', 'a-2', '9'.repeat(64)]) expect(validId(id)).toBe(true);
	for (const id of ['', 'A', 'a_b', '-a', 'a-', '../repo', 'a b', 'x\n', 'x'.repeat(65)]) {
		expect(validId(id)).toBe(false);
	}
});

it('round-trips stable, detached, immutable records without checking out a project', () => {
	const extra = { ...link, path: '/another' };
	const value = validateRegistry({ ...registry, repositories: [link, extra] }, directory);
	extra.path = '/changed';
	expect(value.repositories.map((entry) => entry.path)).toEqual(['/another', '/app']);
	expect(Object.isFrozen(value.projects[0])).toBe(true);
	expect(Object.isFrozen(value.repositories)).toBe(true);
	expect(decodeRegistry(encodeRegistry(value, directory), directory)).toEqual(value);
});

it.each([
	{ schemaVersion: 2 },
	{ extra: 'unknown' },
	{ discovery: 'automatic' },
	{ discovery: null },
	{ discovery: true },
	{ discovery: 'assisted', extra: 'unknown' },
	{ projects: [atlas, { ...atlas, policyPath: '/other' }] },
	{ projects: [atlas, { ...atlas, id: 'alias' }] },
	{ projects: [{ ...atlas, readOnly: 'false' }] },
	{ projects: [{ ...atlas, docsRoot: 'relative' }] },
	{ projects: [{ ...atlas, policyPath: '/atlas/docs/policy' }] },
	{ projects: [{ ...atlas, docsRoot: '/example' }] },
	{ repositories: [{ ...link, path: '/app/../repo' }] },
	{ repositories: [{ ...link, path: '/app\u001b[31m' }] },
	{ repositories: [{ ...link, path: '/example/config' }] },
	{ repositories: [link, link] },
	{ repositories: [{ ...link, projectId: 'missing' }] },
])('refuses invalid or ambiguous registry data %#', (invalid) => {
	expect(() => validateRegistry({ ...registry, ...invalid }, directory)).toThrow();
});

it('rejects duplicate JSON keys, comments, invalid UTF-8 and oversized multibyte output', () => {
	const text = JSON.stringify(registry);
	for (const data of [
		Buffer.from(`{"schema\\u0056ersion":2,${text.slice(1)}`),
		Buffer.from(`//x\n${text}`),
		Buffer.from([255]),
	]) {
		expect(() => decodeRegistry(data, directory)).toThrow('Invalid registry');
	}
	const large = { ...link, path: `/${'é'.repeat(MAX_REGISTRY_BYTES / 2)}` };
	expect(() => encodeRegistry({ ...registry, repositories: [large] }, directory)).toThrow('1 MiB');
});

it('bounds project and repository counts independently of the byte cap', () => {
	const projects = Array.from({ length: 1025 }, (_, i) => ({
		...atlas,
		id: `p${i}`,
		policyPath: `/p${i}`,
	}));
	const repositories = Array.from({ length: 4097 }, (_, i) => ({ ...link, path: `/r${i}` }));
	expect(() => validateRegistry({ ...registry, projects, repositories: [] }, directory)).toThrow();
	expect(() => validateRegistry({ ...registry, repositories }, directory)).toThrow();
});
