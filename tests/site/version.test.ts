import { describe, expect, it } from 'vitest';
import rootManifest from '../../package.json' with { type: 'json' };
import {
	formatReleaseBadge,
	LORE_RELEASE_BADGE,
	LORE_VERSION,
	LORE_VERSION_TAG,
} from '../../site/src/lib/version.ts';

describe('site version helper', () => {
	it('matches root package.json version', () => {
		expect(LORE_VERSION).toBe(rootManifest.version);
		expect(LORE_VERSION_TAG).toBe(`v${rootManifest.version}`);
		expect(LORE_RELEASE_BADGE).toBe(formatReleaseBadge(rootManifest.version));
	});

	it('formats release badges across 0.0.0, 0.x and 1.0+ semver ranges', () => {
		expect(formatReleaseBadge('0.0.0')).toBe('Unreleased · v0.0.0');
		expect(formatReleaseBadge('0.1.0')).toBe('Pre-1.0 · v0.1.0');
		expect(formatReleaseBadge('1.0.0')).toBe('v1.0.0');
		expect(formatReleaseBadge('2.4.1')).toBe('v2.4.1');
	});
});
