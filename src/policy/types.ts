/** Per-document and per-query budgets, validated once at project binding. */
export interface Limits {
	readonly maxDocBytes: number;
	readonly defaultListLimit: number;
	readonly maxListLimit: number;
	readonly defaultSearchLimit: number;
	readonly maxSearchLimit: number;
	readonly defaultMatchesPerFile: number;
	readonly maxMatchesPerFile: number;
	readonly maxLineSnippetChars: number;
}

/** Numbering convention for the project's top-level decision directory. */
export type AdrPolicy =
	| {
			readonly directory: string;
			readonly digits: number;
			readonly bucketSize: number;
			readonly firstBucketStartsAtZero: boolean;
	  }
	| {
			readonly directory: string;
			readonly digits: number;
			readonly bucketSize: null;
	  };

/** Project-owned settings, independent of process options and client identity. */
export interface Policy {
	readonly allowedExtensions: readonly string[];
	readonly excludedPaths: readonly string[];
	readonly limits: Limits;
	readonly adr: AdrPolicy;
	readonly categoryDescriptions: Readonly<Record<string, string>>;
	readonly conventions: readonly string[];
}
