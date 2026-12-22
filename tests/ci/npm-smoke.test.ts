import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { isolated, run } from '../../scripts/release/npmSmoke/environment.ts';
import { verifyTranscript } from '../../scripts/release/npmSmoke/mcp.ts';
import { READ_TOOLS } from '../../src/mcp/types.ts';

it('runs the prefix command outside the checkout with only disposable settings', () => {
	const root = isolated((box) => {
		const script = `#!/usr/bin/env node
process.stdout.write(JSON.stringify({ cwd: process.cwd(), env: process.env }));`;
		writeFileSync(join(box.bin, 'lore'), script, { mode: 0o755 });
		const result = JSON.parse(run(box, 'lore', []).stdout);
		expect(result.cwd).toBe(box.cwd);
		expect(result.env).toMatchObject({
			HOME: box.home,
			XDG_CONFIG_HOME: join(box.home, '.config'),
			TMPDIR: box.temp,
		});
		expect(result.env).not.toHaveProperty('NODE_OPTIONS');
		expect(result.env).not.toHaveProperty('npm_config_userconfig');
		expect(
			result.env.PATH.split(':').every((path: string) => path.startsWith(`${box.root}/`)),
		).toBe(true);
		return box.root;
	});
	expect(existsSync(root)).toBe(false);
});

it.each(['setInterval(() => {}, 1000)', "process.stdout.write('x'.repeat(500000))"])(
	'stops a runaway command and removes the disposable prefix: %s',
	(source) => {
		let root = '';
		expect(() =>
			isolated((box) => {
				root = box.root;
				writeFileSync(join(box.bin, 'lore'), `#!/usr/bin/env node\n${source}`, { mode: 0o755 });
				run(box, 'lore', [], { timeout: 1000 });
			}),
		).toThrow('process limits');
		expect(root).not.toBe('');
		expect(existsSync(root)).toBe(false);
	},
);

function transcript() {
	const tools = READ_TOOLS.map((name) => ({ name, inputSchema: { type: 'object' } }));
	const description = { serverName: 'lore', serverVersion: '0.3.0', readOnly: true };
	const denial = {
		isError: true,
		content: [{ type: 'text', text: 'Disabled in read-only mode.' }],
	};
	function payload(data: object) {
		return { content: [{ type: 'text', text: JSON.stringify(data) }] };
	}
	const replies = [
		{
			protocolVersion: '2025-06-18',
			serverInfo: { name: 'lore', version: '0.3.0' },
			capabilities: { tools: {} },
		},
		{},
		{ tools },
		payload(description),
		payload({ path: 'guide.md', content: 'atlas' }),
		denial,
		denial,
	];
	return replies
		.map((result, i) => `${JSON.stringify({ jsonrpc: '2.0', id: i + 1, result })}\n`)
		.join('');
}

it('requires protocol-only output, matching identity, the selected document and both denials', () => {
	const valid = transcript();
	verifyTranscript(valid, '0.3.0', 'atlas');
	expect(() => verifyTranscript(valid, '0.3.1', 'atlas')).toThrow('identity');
	expect(() => verifyTranscript(valid, '0.3.0', 'beacon')).toThrow('read');
	for (const invalid of [
		`banner\n${valid}`,
		valid.trimEnd(),
		valid.replace('"id":5', '"id":4'),
		valid.replace('"isError":true', '"isError":false'),
		valid.replace('"id":7,"result":{"isError":true', '"id":7,"result":{"isError":false'),
	]) {
		expect(() => verifyTranscript(invalid, '0.3.0', 'atlas')).toThrow();
	}
});
