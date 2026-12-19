import {
	accessSync,
	constants,
	mkdirSync,
	readlinkSync,
	realpathSync,
	symlinkSync,
	unlinkSync,
	type BigIntStats,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import manifest from '../package.json' with { type: 'json' };
import { flags, UsageError } from '../src/cli/options.ts';
import {
	legacyIdentity,
	matches,
	persistentIdentity,
	readLegacyReceiptDev,
	unchanged,
} from '../src/clients/opencode/ownership.ts';
import { installation } from '../src/diagnostics/installation.ts';
import { inspect, owned, sameFile } from '../src/registry/location.ts';
import { withExclusiveFile } from '../src/registry/lock.ts';
import { storedPath } from '../src/registry/paths.ts';
import { publish } from '../src/registry/publication.ts';

const TARGET = resolve(import.meta.dirname, '..', manifest.bin.lore);
const DESTINATION = '~/.local/bin/lore';
const RECEIPT = '.lore-link.json';
const LOCK = '.lore-link.lock';
type Action = 'install' | 'uninstall';

class SetupError extends Error {}

function conflict(): never {
	throw new SetupError(`Check ${DESTINATION} and ${RECEIPT} for a conflict before retrying.`);
}

function checkTarget() {
	const { compatible, entrypoint } = installation();
	if (
		!compatible ||
		!entrypoint ||
		!inspect(TARGET)?.isFile() ||
		realpathSync.native(TARGET) !== TARGET
	)
		throw new SetupError('Check Node.js 24 and the CLI and MCP entrypoints in this checkout.');
	accessSync(TARGET, constants.R_OK | constants.X_OK);
}

function directory(path: string) {
	const stats = inspect(path);
	if (!stats) return;
	if (
		!stats.isDirectory() ||
		!owned(stats) ||
		(stats.mode & 0o022n) !== 0n ||
		realpathSync.native(path) !== path ||
		inspect(join(path, '.git'))
	)
		throw new SetupError('Check ownership, permissions and links from HOME through ~/.local/bin.');
	return stats;
}

function homeDirectory(home: string | undefined) {
	if (!storedPath(home) || dirname(home) === home || home.split(sep).includes('.git'))
		throw new SetupError('Set HOME to an existing, canonical absolute home directory.');
	const original = directory(home);
	if (!original) throw new SetupError('Set HOME to an existing home directory.');
	for (let path = dirname(home); path !== dirname(path); path = dirname(path)) {
		if (inspect(join(path, '.git'))) throw new SetupError('Use a HOME outside repositories.');
	}
	return { path: home, original };
}

/** Capture each directory before preview. Create only missing components on explicit application. */
function layout(home: string | undefined) {
	const root = homeDirectory(home);
	const local = join(root.path, '.local');
	const bin = join(local, 'bin');
	const parents = [root, ...[local, bin].map((path) => ({ path, original: directory(path) }))];
	function check(create = false) {
		for (const parent of parents) {
			const current = directory(parent.path);
			if (parent.original) {
				if (!sameFile(parent.original, current)) conflict();
				continue;
			}
			if (current || !create) conflict();
			mkdirSync(parent.path, { mode: 0o700 });
			parent.original = directory(parent.path);
			if (!parent.original) conflict();
		}
	}
	return {
		check,
		bin,
		link: join(bin, 'lore'),
		receipt: join(bin, RECEIPT),
		lock: join(bin, LOCK),
	};
}

type Layout = ReturnType<typeof layout>;

/** Compare exact bytes rather than interpreting any path supplied by a receipt. */
function proof(link: BigIntStats, bin: BigIntStats) {
	const data = {
		version: 2,
		link: persistentIdentity(link),
		changed: String(link.ctimeNs),
		bin: persistentIdentity(bin),
	};
	return Buffer.from(`${JSON.stringify(data)}\n`);
}

function legacyProof(dev: string, link: BigIntStats, bin: BigIntStats) {
	const data = {
		version: 1,
		link: legacyIdentity(dev, link),
		changed: String(link.ctimeNs),
		bin: legacyIdentity(dev, bin),
	};
	return Buffer.from(`${JSON.stringify(data)}\n`);
}

function matchesProof(path: string, receipt: BigIntStats, link: BigIntStats, bin: BigIntStats) {
	if (matches(path, receipt, proof(link, bin))) return true;
	const legacyDev = link.dev === bin.dev ? readLegacyReceiptDev(path, receipt, 'link') : undefined;
	return legacyDev !== undefined && matches(path, receipt, legacyProof(legacyDev, link, bin));
}

function ownedLink(path: string) {
	const link = inspect(path);
	if (!link?.isSymbolicLink() || !owned(link) || link.nlink !== 1n || readlinkSync(path) !== TARGET)
		conflict();
	unchanged(path, link);
	return link;
}

function installed(paths: Layout) {
	const receipt = inspect(paths.receipt);
	if (!receipt && !inspect(paths.link)) return;
	const bin = directory(paths.bin);
	const link = ownedLink(paths.link);
	if (!bin || !receipt || !matchesProof(paths.receipt, receipt, link, bin)) conflict();
	return { link, receipt };
}

function install(paths: Layout, check: () => void) {
	checkTarget();
	const bin = directory(paths.bin);
	if (!bin) conflict();
	const location = { directory: paths.bin, file: paths.receipt, stats: bin };
	check();
	symlinkSync(TARGET, paths.link);
	const link = ownedLink(paths.link);
	function checkLink() {
		check();
		unchanged(paths.link, link);
	}
	try {
		publish(location, proof(link, bin), undefined, checkLink);
	} catch (error) {
		checkLink();
		unlinkSync(paths.link);
		throw error;
	}
	checkLink();
	if (!installed(paths)) conflict();
	return `Installed ${DESTINATION}. Check that ~/.local/bin is on PATH and run lore version.`;
}

function change(action: Action, apply: boolean, paths: Layout) {
	if (action === 'install') checkTarget();
	if (inspect(paths.lock))
		throw new SetupError(`Check for an active CLI setup or a stale ${LOCK}.`);
	const before = installed(paths);
	if (action === 'install' && before) return `Already installed: ${DESTINATION}.`;
	if (action === 'uninstall' && !before) return `Already absent: ${DESTINATION}.`;
	if (!apply) {
		const operation = before
			? `remove ${DESTINATION} and its ${RECEIPT} receipt`
			: `create missing directories, link this checkout at ${DESTINATION} and save ${RECEIPT}`;
		return `Preview: ${operation}. Use --apply to confirm.`;
	}
	paths.check(action === 'install');
	return withExclusiveFile(paths.lock, 'locked', (_fd, lock) => {
		function check() {
			paths.check();
			unchanged(paths.lock, lock);
		}
		check();
		if (!before) return install(paths, check);
		unchanged(paths.receipt, before.receipt);
		unchanged(paths.link, before.link);
		unlinkSync(paths.link);
		check();
		unchanged(paths.receipt, before.receipt);
		unlinkSync(paths.receipt);
		return `Removed ${DESTINATION} and its receipt.`;
	});
}

/** Accept no destinations or arbitrary commands. Missing consent is always a preview. */
export function runSetup(action: Action) {
	try {
		const { apply } = flags(process.argv.slice(2), { apply: { type: 'boolean' } });
		const message = change(action, apply ?? false, layout(process.env.HOME));
		process.stdout.write(`${message}\n`);
	} catch (error) {
		const usage = error instanceof UsageError;
		let message = 'CLI setup failed. Check permissions and inspect ~/.local/bin before retrying.';
		if (usage) message = `Usage: pnpm run ${action}:cli [--apply]`;
		if (error instanceof SetupError) message = error.message;
		process.stderr.write(`${message}\n`);
		process.exitCode = usage ? 2 : 1;
	}
}
