import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const docs = defineCollection({
	loader: glob({
		base: '../docs',
		pattern: [
			'README.md',
			'architecture/*.md',
			'decisions/*.md',
			'engineering/*.md',
			'guides/*.md',
			'plans/*.md',
			'reference/*.md',
		],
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
