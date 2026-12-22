import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { PUBLIC_DOC_PATTERNS, PUBLIC_DOCS_ROOT } from './lib/public-docs.ts';

const docs = defineCollection({
	loader: glob({
		base: `../${PUBLIC_DOCS_ROOT}`,
		pattern: PUBLIC_DOC_PATTERNS,
		generateId: ({ entry }) => entry.replace(/\\/g, '/'),
	}),
	schema: z
		.object({
			number: z.string().optional(),
			title: z.string().optional(),
			date: z.string().optional(),
			status: z.string().optional(),
		})
		.passthrough(),
});

export const collections = { docs };
