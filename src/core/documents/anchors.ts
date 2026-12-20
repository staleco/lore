/** Convert a Markdown heading into a lowercase GitHub/Astro-compatible anchor slug. */
export function slugifyHeading(heading: string, collapseHyphens = false): string {
	const stripped = heading
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/`([^`]+)`/g, '$1')
		.replace(/[*~]/g, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, '')
		.trim();
	return collapseHyphens ? stripped.replace(/[\s-]+/g, '-') : stripped.replace(/\s/g, '-');
}

/** Collect ATX heading slugs and explicit HTML anchor IDs while skipping fenced code blocks. */
export function collectAnchors(lines: readonly string[], bodyStart: number): ReadonlySet<string> {
	const anchors = new Set<string>();
	const counts = new Map<string, number>();
	let fenceChar = '';
	let fenceLen = 0;

	for (let i = bodyStart; i < lines.length; i++) {
		const line = lines[i] ?? '';
		const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
		if (fenceMatch?.[1]) {
			const marker = fenceMatch[1];
			if (!fenceChar) {
				fenceChar = marker[0] ?? '';
				fenceLen = marker.length;
				continue;
			}
			if (
				marker[0] === fenceChar &&
				marker.length >= fenceLen &&
				/^\s*(`{3,}|~{3,})\s*$/.test(line)
			) {
				fenceChar = '';
				fenceLen = 0;
				continue;
			}
		}
		if (fenceChar) continue;

		const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
		if (heading?.[1]) {
			const primary = slugifyHeading(heading[1], false);
			if (primary) {
				const seen = counts.get(primary) ?? 0;
				counts.set(primary, seen + 1);
				anchors.add(seen === 0 ? primary : `${primary}-${seen}`);
				const collapsed = slugifyHeading(heading[1], true);
				if (collapsed && collapsed !== primary) {
					anchors.add(seen === 0 ? collapsed : `${collapsed}-${seen}`);
				}
			}
		}

		for (const htmlAnchor of line.matchAll(/<a\s+[^>]*(?:id|name)=["']([^"']+)["']/gi)) {
			const id = htmlAnchor[1]?.trim().toLowerCase();
			if (id) anchors.add(id);
		}
	}

	return anchors;
}
