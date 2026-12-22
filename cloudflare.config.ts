// The publication workflow supplies the assembled, verified directory to cf deploy.
export default {
	worker: {
		name: 'lore-docs',
		compatibilityDate: '2026-12-22',
		domains: ['lore.staleco.com'],
		workersDev: false,
		previewUrls: false,
		assets: {
			htmlHandling: 'force-trailing-slash',
			notFoundHandling: 'none',
		},
	},
} as const;
