import { defineConfig } from 'astro/config';
import { DOCS_BUILD } from './src/lib/version.ts';

export default defineConfig({
	base: DOCS_BUILD.base,
	trailingSlash: 'always',
	markdown: {
		shikiConfig: {
			theme: 'github-dark-default',
		},
	},
});
