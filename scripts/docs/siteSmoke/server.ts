import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, relative, resolve, sep } from 'node:path';

export interface StaticSiteServer {
	readonly origin: string;
	readonly base: string;
	readonly close: () => Promise<void>;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
	'.ico': 'image/x-icon',
	'.txt': 'text/plain; charset=utf-8',
	'.xml': 'application/xml; charset=utf-8',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
};

/** Normalize a site base path to '/' or '/segment' without a trailing slash. */
export function normalizeBase(raw?: string): string {
	const trimmed = (raw ?? '/').trim();
	if (!trimmed || trimmed === '/') return '/';
	const stripped = trimmed.replace(/^\/+|\/+$/g, '');
	return stripped ? `/${stripped}` : '/';
}

/** Return any symbolic links found at or inside a built dist directory. */
export function findSymlinksInTree(distDir: string): string[] {
	const rootStat = lstatSync(distDir);
	if (rootStat.isSymbolicLink()) return ['.'];
	if (!rootStat.isDirectory()) {
		throw new Error(`Dist path is not a directory: ${distDir}`);
	}

	const symlinks: string[] = [];
	const queue: string[] = [distDir];
	while (queue.length > 0) {
		const current = queue.shift();
		if (!current) continue;
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const fullPath = join(current, entry.name);
			if (entry.isSymbolicLink()) {
				symlinks.push(relative(distDir, fullPath));
			} else if (entry.isDirectory()) {
				queue.push(fullPath);
			}
		}
	}
	return symlinks.sort();
}

function isWithinRoot(rootDir: string, candidate: string): boolean {
	return candidate === rootDir || candidate.startsWith(`${rootDir}${sep}`);
}

function resolveDistFile(rootDir: string, base: string, rawUrl: string): string | null {
	let pathname: string;
	try {
		pathname = decodeURIComponent(new URL(rawUrl, 'http://127.0.0.1').pathname);
	} catch {
		return null;
	}

	let subPath = pathname;
	if (base !== '/') {
		if (pathname === base) {
			subPath = '/';
		} else if (pathname.startsWith(`${base}/`)) {
			subPath = pathname.slice(base.length);
		} else {
			return null;
		}
	}

	const rel = subPath.replace(/^\/+/, '');
	const candidate = resolve(rootDir, rel);
	if (!isWithinRoot(rootDir, candidate)) return null;

	try {
		const stat = lstatSync(candidate);
		if (stat.isSymbolicLink()) return null;
		if (stat.isFile()) return candidate;
		if (stat.isDirectory()) {
			const indexFile = resolve(candidate, 'index.html');
			const indexStat = lstatSync(indexFile);
			return !indexStat.isSymbolicLink() && indexStat.isFile() ? indexFile : null;
		}
	} catch {
		return null;
	}
	return null;
}

function handleRequest(
	rootDir: string,
	base: string,
	req: IncomingMessage,
	res: ServerResponse,
): void {
	const method = req.method ?? 'GET';
	if (method !== 'GET' && method !== 'HEAD') {
		res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
		res.end('Method Not Allowed');
		return;
	}

	const filePath = resolveDistFile(rootDir, base, req.url ?? '/');
	if (!filePath) {
		res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
		res.end('Not Found');
		return;
	}

	const body = readFileSync(filePath);
	const contentType = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
	res.writeHead(200, {
		'content-type': contentType,
		'content-length': String(body.byteLength),
	});
	res.end(method === 'HEAD' ? undefined : body);
}

/** Start a confined localhost HTTP server serving distDir at the normalized base path. */
export async function startStaticSiteServer(
	distDir: string,
	rawBase = '/',
): Promise<StaticSiteServer> {
	const resolved = resolve(distDir);
	const stat = lstatSync(resolved);
	if (stat.isSymbolicLink() || !stat.isDirectory()) {
		throw new Error(`Dist directory must be a real directory: ${distDir}`);
	}

	const rootDir = realpathSync(resolved);
	const base = normalizeBase(rawBase);
	const server = createServer((req, res) => handleRequest(rootDir, base, req, res));

	await new Promise<void>((resolveReady, rejectReady) => {
		server.once('error', rejectReady);
		server.listen(0, '127.0.0.1', () => {
			server.off('error', rejectReady);
			resolveReady();
		});
	});

	const address = server.address();
	if (!address || typeof address === 'string') {
		await new Promise<void>((done) => server.close(() => done()));
		throw new Error('Failed to bind ephemeral localhost port for static smoke server.');
	}

	return {
		origin: `http://127.0.0.1:${address.port}`,
		base,
		close: () => new Promise<void>((done) => server.close(() => done())),
	};
}
