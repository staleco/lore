/** Metadata exposed by the document engine. No field grants access. */
export interface Frontmatter {
	readonly number?: string;
	readonly title?: string;
	readonly description?: string;
	readonly author?: string;
	readonly date?: string;
	readonly status?: string;
	readonly classification?: string;
	readonly permissions?: readonly string[];
	readonly navigation?: Readonly<Record<string, string>>;
}
