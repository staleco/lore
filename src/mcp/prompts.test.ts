import { describe, expect, it } from 'vitest';
import { syntheticProject } from '../../tests/helpers/syntheticProject.ts';
import { handleMessage } from './protocol.ts';
import { bindServer } from './startup.ts';

function bound(readOnly = true) {
	const project = syntheticProject('Atlas');
	project.seed('decisions/0000-0024/0001-start.md', '---\ntitle: Start\n---\nSECRET BODY TEXT.\n');
	project.seed('private/excluded.md', 'EXCLUDED SECRET TEXT.\n');
	const args = ['--config', project.policyPath, ...(readOnly ? ['--read-only'] : ['--read-write'])];
	return { project, context: bindServer(args) };
}

describe('MCP prompts/list and prompts/get', () => {
	it.each([true, false])('lists all three read-only prompts with readOnly=%s', (readOnly) => {
		const { context } = bound(readOnly);
		const res = handleMessage(context, { jsonrpc: '2.0', id: 1, method: 'prompts/list' });
		expect(res).toEqual({
			jsonrpc: '2.0',
			id: 1,
			result: {
				prompts: [
					expect.objectContaining({
						name: 'onboard',
						arguments: [expect.objectContaining({ name: 'focus', required: false })],
					}),
					expect.objectContaining({
						name: 'learn',
						arguments: [expect.objectContaining({ name: 'focus', required: false })],
					}),
					expect.objectContaining({
						name: 'review',
						arguments: [expect.objectContaining({ name: 'focus', required: false })],
					}),
				],
			},
		});
	});

	it('returns bound read-only skill prompts with optional sanitized focus and zero leaks', () => {
		const { project, context } = bound(true);
		const res = handleMessage(context, {
			jsonrpc: '2.0',
			id: 2,
			method: 'prompts/get',
			params: { name: 'review', arguments: { focus: 'staged\u001b[31m' } },
		});
		expect(res).toMatchObject({
			jsonrpc: '2.0',
			id: 2,
			result: {
				description: expect.any(String),
				messages: [
					{
						role: 'user',
						content: { type: 'text', text: expect.any(String) },
					},
				],
			},
		});
		const text = (res as { result: { messages: [{ content: { text: string } }] } }).result
			.messages[0].content.text;
		expect(text).toContain('/review');
		expect(text).toContain('## Requested focus\n\n- staged\uFFFD[31m');
		expect(text).toContain('## Bound project context (read-only)');
		expect(text).toContain('Visible documents: 1');
		expect(text).not.toContain('SECRET BODY TEXT');
		expect(text).not.toContain('EXCLUDED SECRET TEXT');
		expect(text).not.toContain('private');
		expect(text).not.toContain(project.base);
	});

	it('rejects unknown prompts, invalid arguments, oversized focus, and extra fields with -32602', () => {
		const { context } = bound(true);
		const badRequests = [
			{ method: 'prompts/list', params: { cursor: 'unsupported' } },
			{ method: 'prompts/get', params: {} },
			{ method: 'prompts/get', params: { name: 'unknown-skill' } },
			{ method: 'prompts/get', params: { name: 'onboard', extra: true } },
			{ method: 'prompts/get', params: { name: 'onboard', arguments: 'not-object' } },
			{ method: 'prompts/get', params: { name: 'onboard', arguments: { extra: 'x' } } },
			{ method: 'prompts/get', params: { name: 'onboard', arguments: { focus: 42 } } },
			{
				method: 'prompts/get',
				params: { name: 'onboard', arguments: { focus: 'a'.repeat(201) } },
			},
		];
		for (const [idx, req] of badRequests.entries()) {
			const res = handleMessage(context, { jsonrpc: '2.0', id: idx + 10, ...req });
			expect(res).toMatchObject({ id: idx + 10, error: { code: -32602 } });
			expect(JSON.stringify(res)).not.toContain('unknown-skill');
		}
	});
});
