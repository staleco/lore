import { expect, it } from 'vitest';
import { syntheticPolicy } from '../../../tests/helpers/syntheticProject.ts';
import { nextDecision } from './numbering.ts';

it('starts with one and crosses zero-based first bucket boundaries', () => {
	const { adr } = syntheticPolicy();
	expect(nextDecision(undefined, adr)).toEqual({
		highestNumber: null,
		nextNumber: '0001',
		bucketDirectory: 'decisions/000-025',
		suggestedPathPrefix: 'decisions/000-025/0001-',
	});
	expect(nextDecision(24, adr).bucketDirectory).toBe('decisions/000-025');
	expect(nextDecision(25, adr).bucketDirectory).toBe('decisions/026-050');
});

it('respects other digit widths and refuses unrepresentable identifiers', () => {
	const { adr } = syntheticPolicy('Meridian');
	expect(nextDecision(0, adr).suggestedPathPrefix).toBe('records/001-010/001-');
	expect(nextDecision(10, adr).suggestedPathPrefix).toBe('records/011-020/011-');
	expect(() => nextDecision(999, adr)).toThrow('exhausted');
});

it('suggests flat paths directly under the decision directory when bucketSize is null', () => {
	const adr = { directory: 'decisions', digits: 4, bucketSize: null } as const;
	expect(nextDecision(undefined, adr)).toEqual({
		highestNumber: null,
		nextNumber: '0001',
		bucketDirectory: null,
		suggestedPathPrefix: 'decisions/0001-',
	});
	expect(nextDecision(13, adr)).toEqual({
		highestNumber: '0013',
		nextNumber: '0014',
		bucketDirectory: null,
		suggestedPathPrefix: 'decisions/0014-',
	});
	expect(() => nextDecision(9999, adr)).toThrow('exhausted');
});
