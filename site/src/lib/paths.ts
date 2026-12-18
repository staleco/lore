/** Normalize Astro's base URL (e.g. "/" or "/lore/") and join with a site-relative path. */
export function withBase(path: string, baseUrl: string = '/'): string {
	const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
	if (!path || path === '/') return normalizedBase;
	if (/^(?:https?:|mailto:|#)/.test(path)) return path;
	const cleanPath = path.replace(/^\/+/, '');
	return `${normalizedBase}${cleanPath}`;
}
