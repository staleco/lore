/** Lore Illuminated Twilight terminal palette (from site/styles.css). */
export const LORE_PALETTE = {
	cobalt: [107, 147, 255],
	iris: [176, 148, 232],
	rose: [240, 138, 176],
	emerald: [76, 211, 150],
	amber: [242, 180, 80],
	muted: [132, 129, 122],
	ink: [243, 241, 234],
} as const;

type Rgb = readonly [number, number, number];

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const POSITIVE_VALUES = new Set(['available', 'verified', 'read-only', 'matching', 'installed']);
const WARNING_VALUES = new Set([
	'unknown',
	'untested',
	'unspecified',
	'not inspected',
	'read-write',
	'proposed',
]);
const NEGATIVE_VALUES = new Set([
	'failed',
	'incompatible',
	'missing',
	'missing entrypoint',
	'mismatch',
	'invalid',
	'conflict',
]);

function paint(text: string, rgb: Rgb, bold = false): string {
	return `${bold ? BOLD : ''}\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${text}${RESET}`;
}

export interface ColorCheckOptions {
	readonly isTTY?: boolean | undefined;
	readonly env?: Readonly<Record<string, string | undefined>>;
}

/** Enable Lore ANSI styling only on interactive terminals when NO_COLOR is unset. */
export function supportsColor(options: ColorCheckOptions): boolean {
	const env = options.env ?? process.env;
	if (!options.isTTY) return false;
	if (env.NO_COLOR !== undefined) return false;
	if (env.TERM === 'dumb') return false;
	return true;
}

function styleStatusToken(status: string): string {
	const lower = status.toLowerCase();
	if (lower === 'accepted' || lower === 'active' || lower === 'verified') {
		return paint(`[${status}]`, LORE_PALETTE.emerald);
	}
	if (lower === 'proposed' || lower === 'draft' || lower === 'experimental') {
		return paint(`[${status}]`, LORE_PALETTE.amber);
	}
	if (lower === 'deprecated' || lower === 'rejected' || lower === 'superseded') {
		return paint(`[${status}]`, LORE_PALETTE.rose);
	}
	return paint(`[${status}]`, LORE_PALETTE.iris);
}

function styleKeyValue(key: string, value: string): string {
	const lower = value.toLowerCase();
	let styledValue = paint(value, LORE_PALETTE.ink);
	if (key === 'Lore CLI' || key === 'Project' || key === 'Next' || key === 'Prefix') {
		styledValue = paint(value, LORE_PALETTE.cobalt, true);
	} else if (POSITIVE_VALUES.has(lower)) {
		styledValue = paint(value, LORE_PALETTE.emerald, true);
	} else if (WARNING_VALUES.has(lower)) {
		styledValue = paint(value, LORE_PALETTE.amber);
	} else if (NEGATIVE_VALUES.has(lower)) {
		styledValue = paint(value, LORE_PALETTE.rose, true);
	}
	return `${paint(`${key}:`, LORE_PALETTE.muted)} ${styledValue}`;
}

function styleStdoutLine(line: string): string {
	if (!line) return line;
	if (line === 'Lore Doctor') return paint(line, LORE_PALETTE.cobalt, true);
	if (line.startsWith('PASS  ')) {
		return `${paint('PASS', LORE_PALETTE.emerald, true)}  ${paint(line.slice(6), LORE_PALETTE.ink)}`;
	}
	if (line.startsWith('WARN  ')) {
		return `${paint('WARN', LORE_PALETTE.amber, true)}  ${paint(line.slice(6), LORE_PALETTE.ink)}`;
	}
	if (line.startsWith('FAIL  ')) {
		return `${paint('FAIL', LORE_PALETTE.rose, true)}  ${paint(line.slice(6), LORE_PALETTE.ink)}`;
	}
	const searchMatch = /^(\s+\d+): (.*)$/.exec(line);
	if (searchMatch) {
		return `${paint(`${searchMatch[1]}:`, LORE_PALETTE.muted)} ${searchMatch[2]}`;
	}
	const docRow = /^([^\s:]+\.md)(?: \[([^\]]+)\])?(?: — (.+))?$/.exec(line);
	if (docRow) {
		const pathPart = paint(docRow[1] ?? line, LORE_PALETTE.cobalt);
		const statusPart = docRow[2] ? ` ${styleStatusToken(docRow[2])}` : '';
		const titlePart = docRow[3]
			? ` ${paint('—', LORE_PALETTE.muted)} ${paint(docRow[3], LORE_PALETTE.ink)}`
			: '';
		return `${pathPart}${statusPart}${titlePart}`;
	}
	const kv = /^([A-Z][A-Za-z0-9.() /-]+): (.+)$/.exec(line);
	if (kv) return styleKeyValue(kv[1] ?? '', kv[2] ?? '');
	return line;
}

function styleStderrLine(line: string): string {
	if (line.startsWith('FAIL:')) {
		return `${paint('FAIL:', LORE_PALETTE.rose, true)}${line.slice(5)}`;
	}
	if (line.startsWith('WARN:')) {
		return `${paint('WARN:', LORE_PALETTE.amber, true)}${line.slice(5)}`;
	}
	return line ? paint(line, LORE_PALETTE.rose) : line;
}

/** Apply Lore's terminal theme to CLI stdout when interactive color is enabled. */
export function formatCliStdout(text: string, argv: readonly string[], enabled: boolean): string {
	if (!enabled || !text) return text;
	if (argv.includes('--json')) return text;
	const [cmd, sub] = argv;
	if (
		cmd === 'read' ||
		(cmd === 'adr' && sub === 'read') ||
		(cmd === 'policy' && sub === 'template')
	)
		return text;
	return text.split('\n').map(styleStdoutLine).join('\n');
}

/** Apply Lore's terminal theme to CLI stderr diagnostics when interactive color is enabled. */
export function formatCliStderr(text: string, enabled: boolean): string {
	if (!enabled || !text) return text;
	return text.split('\n').map(styleStderrLine).join('\n');
}
