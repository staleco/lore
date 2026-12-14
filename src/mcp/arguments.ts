/** JSON-RPC parameters and MCP tool inputs must be objects, never arrays. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type Field = { readonly description: string } & (
	| { type: 'string'; minLength?: number; enum?: string[] }
	| { type: 'boolean' }
	| { type: 'integer'; minimum: number; maximum?: number }
);

export interface InputSchema {
	readonly type: 'object';
	readonly properties: Readonly<Record<string, Field>>;
	readonly additionalProperties: false;
	readonly required?: readonly string[];
}

function validField(field: Field, value: unknown) {
	switch (field.type) {
		case 'string':
			return (
				typeof value === 'string' && value.isWellFormed() && value.length >= (field.minLength ?? 0)
			);
		case 'boolean':
			return typeof value === 'boolean';
		case 'integer':
			return typeof value === 'number' && Number.isSafeInteger(value) && value >= field.minimum;
	}
}

/** Validate wire types and required keys. The engine applies case-insensitive filters and limit caps. */
export function accepts(schema: InputSchema, raw: unknown): raw is Record<string, unknown> {
	if (!isRecord(raw)) return false;
	if (schema.required?.some((key) => !Object.hasOwn(raw, key))) return false;
	for (const [name, value] of Object.entries(raw)) {
		const field = schema.properties[name];
		if (!Object.hasOwn(schema.properties, name) || !field || !validField(field, value))
			return false;
	}
	return true;
}
