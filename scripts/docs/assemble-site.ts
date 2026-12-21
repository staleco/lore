import { parseArgs } from 'node:util';
import { type AssemblyOptions, assembleSite } from './snapshots/assemble.ts';
import { createSnapshot } from './snapshots/create.ts';
import { identity, type SnapshotIdentity } from './snapshots/manifest.ts';
import { verifySnapshot } from './snapshots/verify.ts';
import { siteBase } from './snapshots/versions.ts';

const USAGE = `Usage: node scripts/docs/assemble-site.ts
  create --dist <dir> --version <vX.Y.Z|next> --commit <sha> --base <path> --out <new-dir>
  verify --snapshot <dir> [--sha256 <manifest-digest>]
  assemble --snapshot <dir> [--snapshot <dir> ...] (--initial | --previous <versions.json>) --out <new-dir>`;

type Command =
	| ({ action: 'create'; dist: string; output: string } & SnapshotIdentity)
	| { action: 'verify'; snapshot: string; digest: string | undefined }
	| ({ action: 'assemble' } & AssemblyOptions);

const stringOption = { type: 'string' } as const;

function required(value: string | undefined): string {
	if (!value || value.includes('\0')) throw new Error(USAGE);
	return value;
}

function parseCreate(args: string[]): Command {
	const { values } = parseArgs({
		args,
		options: {
			dist: stringOption,
			version: stringOption,
			commit: stringOption,
			base: stringOption,
			out: stringOption,
		},
	});
	return {
		action: 'create',
		dist: required(values.dist),
		output: required(values.out),
		...identity({ ...values, base: siteBase(required(values.base)) }),
	};
}

function parseAssembly(args: string[]): Command {
	const { values } = parseArgs({
		args,
		options: {
			snapshot: { type: 'string', multiple: true },
			previous: stringOption,
			initial: { type: 'boolean' },
			out: stringOption,
		},
	});
	if (!values.snapshot || Boolean(values.initial) === (values.previous !== undefined)) {
		throw new Error(USAGE);
	}
	return {
		action: 'assemble',
		snapshots: values.snapshot.map(required),
		previous: values.initial ? null : required(values.previous),
		output: required(values.out),
	};
}

/** Parse all arguments before touching input or output directories. */
export function parseCommand([action, ...args]: readonly string[]): Command {
	const seen = new Set<string>();
	for (const arg of args) {
		if (!arg.startsWith('--')) continue;
		const name = arg.split('=', 1)[0] ?? '';
		if (action === 'assemble' && name === '--snapshot') continue;
		if (seen.has(name)) throw new Error(USAGE);
		seen.add(name);
	}
	if (action === 'create') return parseCreate(args);
	if (action === 'assemble') return parseAssembly(args);
	if (action !== 'verify') throw new Error(USAGE);
	const { values } = parseArgs({
		args,
		options: { snapshot: stringOption, sha256: stringOption },
	});
	if (values.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(values.sha256)) {
		throw new Error(USAGE);
	}
	return { action, snapshot: required(values.snapshot), digest: values.sha256 };
}

function main(): void {
	let command: Command;
	try {
		command = parseCommand(process.argv.slice(2));
	} catch {
		process.stderr.write(`${USAGE}\n`);
		process.exitCode = 2;
		return;
	}
	try {
		let result: unknown;
		switch (command.action) {
			case 'create':
				result = createSnapshot(command);
				break;
			case 'verify':
				result = verifySnapshot(command.snapshot, command.digest);
				break;
			case 'assemble':
				result = assembleSite(command);
				break;
		}
		process.stdout.write(`${JSON.stringify(result)}\n`);
	} catch (error) {
		const message =
			error instanceof Error && error.constructor === Error && !('code' in error)
				? error.message
				: 'Check snapshot metadata, input paths and permissions. Output must be new.';
		process.stderr.write(`${message}\n`);
		process.exitCode = 1;
	}
}

if (import.meta.main) main();
