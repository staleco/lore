import { describe, expect, it } from 'vitest';
import rootManifest from '../../package.json' with { type: 'json' };
import siteManifest from '../../site/package.json' with { type: 'json' };
import { LORE_VERSION, npmInstallTarget, resolveDocsBuild } from '../../site/src/lib/version.ts';

const versions = { version: '0.1.0', siteVersion: '0.1.0' };

describe('documentation build identity', () => {
	it('pins npm installs only on release pages, including the first patch snapshot', () => {
		const input = { version: '0.1.1', siteVersion: '0.1.1' };
		const release = resolveDocsBuild({ ...input, target: 'v0.1.1' });
		expect(npmInstallTarget(release)).toBe('@staleco/lore@0.1.1');
		expect(npmInstallTarget(resolveDocsBuild({ ...input, target: 'next' }))).toBe('@staleco/lore');
		expect(npmInstallTarget(resolveDocsBuild({ version: '0.0.0', siteVersion: '0.0.0' }))).toBe(
			'@staleco/lore',
		);
	});

	it('keeps CLI examples and the site manifest aligned with the root version', () => {
		expect(LORE_VERSION).toBe(rootManifest.version);
		expect(siteManifest.version).toBe(rootManifest.version);
	});

	it('defaults to unreleased documentation even after a version bump', () => {
		expect(resolveDocsBuild(versions)).toEqual({
			base: '/',
			label: 'Next · Unreleased',
			sourceRef: 'main',
		});
		expect(resolveDocsBuild({ ...versions, base: '/lore/' }).base).toBe('/lore');
		expect(resolveDocsBuild({ version: '0.0.0', siteVersion: '0.0.0' }).label).toContain(
			'Unreleased',
		);
	});

	it('distinguishes a named preview from a release of the same software version', () => {
		const input = { ...versions, base: '/lore/' };
		expect(resolveDocsBuild({ ...input, target: 'next' })).toEqual({
			base: '/lore/next',
			label: 'Next · Unreleased',
			sourceRef: 'main',
		});
		expect(resolveDocsBuild({ ...input, target: 'v0.1.0' })).toEqual({
			base: '/lore/v0.1.0',
			label: 'Pre-1.0 · v0.1.0',
			sourceRef: 'v0.1.0',
		});
	});

	it('mounts a stable patch release at its exact tag under the domain root', () => {
		const input = { version: '2.4.1', siteVersion: '2.4.1', target: 'v2.4.1', base: '/' };
		expect(resolveDocsBuild(input)).toEqual({
			base: '/v2.4.1',
			label: 'v2.4.1',
			sourceRef: 'v2.4.1',
		});
	});

	it.each(['', 'main', '0.1.0', 'v0.0.0', 'v0.01.0', 'v0.1.0-rc.1', '../v0.1.0', 'v0.1.0 '])(
		'rejects an invalid release target %j instead of falling back to a preview',
		(target) => {
			expect(() => resolveDocsBuild({ ...versions, target })).toThrow('LORE_DOCS_VERSION');
		},
	);

	it('rejects a release if either manifest disagrees with the tag', () => {
		const input = { ...versions, target: 'v0.1.0' };
		expect(() => resolveDocsBuild({ ...input, version: '0.2.0' })).toThrow('package.json');
		expect(() => resolveDocsBuild({ ...input, siteVersion: '0.2.0' })).toThrow('package.json');
	});
});
