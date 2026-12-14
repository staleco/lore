/** New policy data for each case, with intentionally different project rules. */
export function syntheticPolicy(name = 'Atlas') {
	const atlas = name === 'Atlas';
	const directory = atlas ? 'decisions' : 'records';
	return {
		docsRoot: '../docs',
		allowedExtensions: ['.md'],
		excludedPaths: ['private', 'notes/scratch'],
		limits: {
			maxDocBytes: atlas ? 1024 : 512,
			defaultListLimit: 2,
			maxListLimit: atlas ? 3 : 2,
			defaultSearchLimit: 1,
			maxSearchLimit: 2,
			defaultMatchesPerFile: 1,
			maxMatchesPerFile: 2,
			maxLineSnippetChars: 16,
		},
		adr: {
			directory,
			digits: atlas ? 4 : 3,
			bucketSize: atlas ? 25 : 10,
			firstBucketStartsAtZero: atlas,
		},
		categories: { [directory]: `${name} choices` },
		conventions: [`Use ${name} terminology.`],
	};
}
