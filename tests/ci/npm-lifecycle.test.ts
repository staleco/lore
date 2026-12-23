import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { isolated, type Sandbox } from '../../scripts/release/npmSmoke/environment.ts';
import {
	preserve,
	saveArtifact,
	verifyInstallation,
	verifyRemoval,
} from '../../scripts/release/npmSmoke/lifecycle.ts';

it('rejects different archive bytes before npm sees the candidate', () => {
	isolated((box) => {
		const archive = {
			filename: 'fixture.tgz',
			version: '0.1.0',
			integrity: `sha512-${createHash('sha512').update('trusted').digest('base64')}`,
			bytes: Buffer.from('changed'),
		};
		expect(() => saveArtifact(box, 'candidate', archive)).toThrow('integrity');
	});
});

function fixture(box: Sandbox) {
	const base = join(box.prefix, 'lib/node_modules/@staleco/lore');
	const manifest = { name: '@staleco/lore', version: '0.1.0', os: ['darwin'], cpu: ['x64'] };
	for (const [name, script] of [
		['lore', 'cli/main.js'],
		['lore-mcp', 'mcp/server.js'],
	] as const) {
		const path = join(base, 'src', script);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, '#!/usr/bin/env node\nprocess.stdout.write("lore 0.1.0\\n");', {
			mode: 0o755,
		});
		symlinkSync(path, join(box.bin, name));
	}
	const path = join(base, 'package.json');
	writeFileSync(path, JSON.stringify(manifest));
	return { manifest, path };
}

it('detects stale versions, broadened platform support and executable redirection', () => {
	isolated((box) => {
		const { path, manifest } = fixture(box);
		verifyInstallation(box, '0.1.0');
		expect(() => verifyInstallation(box, '0.2.0')).toThrow('installed package');
		writeFileSync(path, JSON.stringify({ ...manifest, version: '0.2.0' }));
		expect(() => verifyInstallation(box, '0.2.0')).toThrow('CLI version');
		writeFileSync(path, JSON.stringify({ ...manifest, cpu: ['x64', 'arm64'] }));
		expect(() => verifyInstallation(box, '0.1.0')).toThrow('platform');
		writeFileSync(path, JSON.stringify(manifest));
		const mcp = join(box.bin, 'lore-mcp');
		unlinkSync(mcp);
		symlinkSync(process.execPath, mcp);
		expect(() => verifyInstallation(box, '0.1.0')).toThrow('outside the package');
	});
});

it('checks the installed PostHog destination without passing analytics settings to commands', () => {
	const token = `phc_${'a'.repeat(44)}`;
	vi.stubEnv('POSTHOG_PROJECT_TOKEN', token);
	vi.stubEnv('POSTHOG_TELEMETRY', '1');
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	isolated((box) => {
		const { path, manifest } = fixture(box);
		expect(() => verifyInstallation(box, '0.1.0', token)).toThrow('PostHog');
		writeFileSync(path, JSON.stringify({ ...manifest, posthogProjectToken: token }));
		verifyInstallation(box, '0.1.0', token);
		expect(() => verifyInstallation(box, '0.1.0')).toThrow('PostHog');
		expect(() => verifyInstallation(box, '0.1.0', `phc_${'b'.repeat(44)}`)).toThrow('PostHog');
		for (const env of [box.env, box.npmEnv]) {
			expect(env).not.toHaveProperty('POSTHOG_TELEMETRY');
			expect(env).not.toHaveProperty('POSTHOG_PROJECT_TOKEN');
		}
	});
});

it('rejects a dangling link after uninstall even when the package is gone', () => {
	isolated((box) => {
		verifyRemoval(box);
		symlinkSync(join(box.root, 'missing'), join(box.bin, 'lore-mcp'));
		expect(() => verifyRemoval(box)).toThrow('left behind');
	});
});

it('notices changed bytes, access modes, extra entries and link substitution in user data', () => {
	isolated((box) => {
		const file = join(box.home, 'settings.json');
		writeFileSync(file, 'one', { mode: 0o600 });
		const unchanged = preserve(box.home);
		writeFileSync(file, 'two');
		expect(unchanged).toThrow('change');
		writeFileSync(file, 'one');
		chmodSync(file, 0o644);
		expect(unchanged).toThrow('change');
		chmodSync(file, 0o600);
		unchanged();
		const extra = join(box.home, 'unexpected');
		mkdirSync(extra);
		expect(unchanged).toThrow('change');
		unlinkSync(file);
		symlinkSync(extra, file);
		expect(unchanged).toThrow('link');
	});
});
