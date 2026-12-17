import { accessSync, constants, lstatSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

export const TUI_BINARY_NAME = 'lore-tui';

const PLATFORM_PACKAGES: Readonly<Record<string, string>> = {
	'darwin-arm64': '@staleco/lore-tui-darwin-arm64',
	'darwin-x64': '@staleco/lore-tui-darwin-x64',
	'linux-arm64': '@staleco/lore-tui-linux-arm64',
	'linux-x64': '@staleco/lore-tui-linux-x64',
};

export interface ResolvedTuiBinary {
	readonly path: string;
	readonly source: 'platform-package' | 'local-build';
}

export interface ResolveTuiBinaryOptions {
	readonly platform?: NodeJS.Platform;
	readonly arch?: string;
	readonly packageRoot?: string;
	readonly resolvePackage?: (specifier: string) => string;
}

function binaryFilename(platform: NodeJS.Platform): string {
	return platform === 'win32' ? `${TUI_BINARY_NAME}.exe` : TUI_BINARY_NAME;
}

function isExecutableRegularFile(filePath: string): boolean {
	try {
		const stats = lstatSync(filePath);
		if (!stats.isFile() || stats.isSymbolicLink()) return false;
		accessSync(filePath, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/** Map a Node platform/arch pair to its optional platform binary package name, if supported. */
export function platformPackageName(
	platform: NodeJS.Platform = process.platform,
	arch: string = process.arch,
): string | undefined {
	return PLATFORM_PACKAGES[`${platform}-${arch}`];
}

function resolveFromPackage(
	packageName: string,
	filename: string,
	resolver: (specifier: string) => string,
): string | undefined {
	try {
		const candidate = resolver(`${packageName}/bin/${filename}`);
		return isExecutableRegularFile(candidate) ? candidate : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Resolve the optional Charm TUI binary without consulting arbitrary PATH entries.
 * Checks an installed platform optionalDependency first, then the local checkout build.
 */
export function resolveTuiBinary(
	options: ResolveTuiBinaryOptions = {},
): ResolvedTuiBinary | undefined {
	const platform = options.platform ?? process.platform;
	const arch = options.arch ?? process.arch;
	const filename = binaryFilename(platform);
	const packageName = platformPackageName(platform, arch);
	if (packageName) {
		const resolver = options.resolvePackage ?? createRequire(import.meta.url).resolve;
		const packaged = resolveFromPackage(packageName, filename, resolver);
		if (packaged) return { path: packaged, source: 'platform-package' };
	}
	const root = options.packageRoot ?? resolve(import.meta.dirname, '..');
	const localPath = resolve(root, 'bin', filename);
	if (isExecutableRegularFile(localPath)) return { path: localPath, source: 'local-build' };
	return undefined;
}
