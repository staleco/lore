import { defineConfig } from 'astro/config';

const rawBase = process.env.ASTRO_BASE?.trim() || '/';
const base = rawBase === '/' ? '/' : `/${rawBase.replace(/^\/+|\/+$/g, '')}`;

export default defineConfig({
	base,
	trailingSlash: 'always',
	markdown: {
		shikiConfig: {
			theme: 'github-dark-default',
		},
	},
});
