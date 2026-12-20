import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createDocumentEngine } from '../../src/core/documentEngine.ts';
import { createProjectSession } from '../../src/projects/projectSession.ts';
import { selectWorkspace } from '../../src/projects/workspace.ts';
import { readRegistry } from '../../src/registry/storage.ts';

export interface BenchOptions {
	readonly docs?: number;
	readonly iterations?: number;
	readonly registryProjects?: number;
	readonly linksPerProject?: number;
}

export interface MetricSummary {
	readonly name: string;
	readonly medianMs: number;
	readonly p95Ms: number;
	readonly samples: number;
}

export interface BenchReport {
	readonly docs: number;
	readonly iterations: number;
	readonly registryProjects: number;
	readonly registryLinks: number;
	readonly nodeVersion: string;
	readonly platform: string;
	readonly arch: string;
	readonly heapUsedDeltaKiB: number;
	readonly metrics: readonly MetricSummary[];
}

const SERVER_SCRIPT = resolve(import.meta.dirname, '../../src/mcp/server.ts');
const CATEGORIES = ['architecture', 'guides', 'reference', 'decisions'] as const;
const STATUSES = ['accepted', 'proposed', 'draft'] as const;

function percentile(sorted: readonly number[], ratio: number): number {
	if (!sorted.length) return 0;
	const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio));
	return Number((sorted[index] ?? 0).toFixed(3));
}

function measureSync(name: string, iterations: number, fn: () => void): MetricSummary {
	fn(); // warmup
	const timings: number[] = [];
	for (let i = 0; i < iterations; i += 1) {
		const start = performance.now();
		fn();
		timings.push(performance.now() - start);
	}
	timings.sort((a, b) => a - b);
	return {
		name,
		medianMs: percentile(timings, 0.5),
		p95Ms: percentile(timings, 0.95),
		samples: timings.length,
	};
}

function buildDocContent(index: number, category: string, status: string): string {
	const filler = Array.from(
		{ length: 24 },
		(_, line) =>
			`Paragraph ${line + 1}: Lore keeps project architecture and boundary documentation inside the owning repository.`,
	).join('\n');
	const rare = index % 50 === 0 ? '\nMarker: rare-latency-sentinel\n' : '';
	return [
		'---',
		`title: Synthetic ${category} document ${index}`,
		`status: ${status}`,
		'date: 2026-12-18',
		'---',
		'',
		`# Synthetic ${category} document ${index}`,
		'',
		filler,
		rare,
	].join('\n');
}

function seedBenchProject(root: string, docCount: number) {
	const projectDir = join(root, 'project');
	const docsDir = join(projectDir, 'docs');
	for (const category of CATEGORIES) mkdirSync(join(docsDir, category), { recursive: true });
	const policyPath = join(projectDir, 'lore.config.json');
	writeFileSync(
		policyPath,
		`${JSON.stringify(
			{
				docsRoot: './docs',
				allowedExtensions: ['.md'],
				excludedPaths: ['private'],
				limits: {
					maxDocBytes: 65536,
					defaultListLimit: 50,
					maxListLimit: 200,
					defaultSearchLimit: 20,
					maxSearchLimit: 100,
					defaultMatchesPerFile: 5,
					maxMatchesPerFile: 20,
					maxLineSnippetChars: 200,
				},
				adr: { directory: 'decisions', digits: 4, bucketSize: null },
				categories: {
					architecture: 'Architecture overview',
					decisions: 'Architecture decision records',
					guides: 'Guides',
					reference: 'Reference',
				},
				conventions: ['Keep synthetic documents self-contained.'],
			},
			null,
			2,
		)}\n`,
	);
	let adrSeq = 0;
	let sampleDoc = '';
	for (let i = 1; i <= docCount; i += 1) {
		const category = CATEGORIES[(i - 1) % CATEGORIES.length] ?? 'guides';
		const status = STATUSES[(i - 1) % STATUSES.length] ?? 'accepted';
		const fileName =
			category === 'decisions'
				? `${String(++adrSeq).padStart(4, '0')}-decision-${adrSeq}.md`
				: `doc-${String(i).padStart(4, '0')}.md`;
		const relPath = `${category}/${fileName}`;
		if (!sampleDoc) sampleDoc = relPath;
		writeFileSync(join(docsDir, relPath), buildDocContent(i, category, status));
	}
	return { projectDir, docsDir, policyPath, sampleDoc };
}

function seedBenchRegistry(
	root: string,
	projectCount: number,
	linksPerProject: number,
	realTarget: {
		readonly projectDir: string;
		readonly policyPath: string;
		readonly docsDir: string;
	},
) {
	const registryDir = join(root, 'registry');
	mkdirSync(registryDir, { mode: 0o700 });
	chmodSync(registryDir, 0o700);
	const projects: Array<{ id: string; policyPath: string; docsRoot: string; readOnly: boolean }> =
		[];
	const repositories: Array<{ path: string; projectId: string }> = [];
	for (let p = 0; p < projectCount; p += 1) {
		const id = `proj-${String(p + 1).padStart(3, '0')}`;
		const policyPath =
			p === 0 ? realTarget.policyPath : join(root, 'virtual', id, 'lore.config.json');
		const docsRoot = p === 0 ? realTarget.docsDir : join(root, 'virtual', id, 'docs');
		projects.push({ id, policyPath, docsRoot, readOnly: true });
		for (let r = 0; r < linksPerProject; r += 1) {
			const path =
				p === 0 && r === 0
					? realTarget.projectDir
					: join(root, 'virtual', id, `repo-${String(r + 1).padStart(2, '0')}`);
			repositories.push({ path, projectId: id });
		}
	}
	const file = join(registryDir, 'projects.json');
	writeFileSync(
		file,
		`${JSON.stringify({ schemaVersion: 1, discovery: 'explicit', projects, repositories }, null, 2)}\n`,
		{ mode: 0o600 },
	);
	chmodSync(file, 0o600);
	return registryDir;
}

function mcpColdRoundTrip(policyPath: string): Promise<number> {
	return new Promise((resolvePromise, reject) => {
		const start = performance.now();
		const child = spawn(process.execPath, [SERVER_SCRIPT, '--config', policyPath], {
			stdio: ['pipe', 'pipe', 'pipe'],
			env: { PATH: process.env.PATH ?? '' },
		});
		let buffer = '';
		let responses = 0;
		const timer = setTimeout(() => {
			child.kill('SIGKILL');
			reject(new Error('MCP benchmark timed out.'));
		}, 10_000);
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => {
			buffer += chunk;
			let newline = buffer.indexOf('\n');
			while (newline !== -1) {
				const line = buffer.slice(0, newline).trim();
				buffer = buffer.slice(newline + 1);
				if (line) {
					responses += 1;
					if (responses === 3) child.stdin.end();
				}
				newline = buffer.indexOf('\n');
			}
		});
		child.on('error', (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			if (code !== 0 || responses < 3) {
				reject(new Error(`MCP benchmark exited with code ${code ?? -1} (${responses} responses).`));
				return;
			}
			resolvePromise(performance.now() - start);
		});
		const frames = [
			JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'initialize',
				params: {
					protocolVersion: '2025-06-18',
					capabilities: {},
					clientInfo: { name: 'bench', version: '0.0.0' },
				},
			}),
			JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
			JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
			JSON.stringify({
				jsonrpc: '2.0',
				id: 3,
				method: 'tools/call',
				params: { name: 'search_docs', arguments: { query: 'rare-latency-sentinel' } },
			}),
		];
		child.stdin.write(`${frames.join('\n')}\n`);
	});
}

/** Run the synthetic engine, registry and cold MCP benchmark in a disposable temp tree. */
export async function runBench(options: BenchOptions = {}): Promise<BenchReport> {
	const docs = options.docs ?? 250;
	const iterations = options.iterations ?? 7;
	const registryProjects = options.registryProjects ?? 100;
	const linksPerProject = options.linksPerProject ?? 5;
	const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lore-bench-')));
	try {
		const target = seedBenchProject(root, docs);
		const registryDir = seedBenchRegistry(root, registryProjects, linksPerProject, target);
		const session = createProjectSession({ policyPath: target.policyPath, readOnly: true });
		const engine = createDocumentEngine(session);
		const heapBefore = process.memoryUsage().heapUsed;

		const metrics: MetricSummary[] = [
			measureSync('describe_docs', iterations, () => {
				engine.describe();
			}),
			measureSync('audit_docs', iterations, () => {
				engine.audit();
			}),
			measureSync('list_docs (unfiltered)', iterations, () => {
				engine.list();
			}),
			measureSync('list_docs (category+status)', iterations, () => {
				engine.list({ category: 'decisions', status: 'accepted' });
			}),
			measureSync('search_docs (selective)', iterations, () => {
				engine.search({ query: 'rare-latency-sentinel' });
			}),
			measureSync('search_docs (broad, beyond limit)', iterations, () => {
				engine.search({ query: 'boundary', limit: 20 });
			}),
			measureSync('read_doc (full)', iterations, () => {
				engine.read({ path: target.sampleDoc });
			}),
			measureSync('read_doc (ranged 1..15)', iterations, () => {
				engine.read({ path: target.sampleDoc, startLine: 1, endLine: 15 });
			}),
			measureSync('next_adr_number (flat)', iterations, () => {
				engine.nextAdrNumber();
			}),
			measureSync(
				`registry read + selectWorkspace (${registryProjects}p/${registryProjects * linksPerProject}r)`,
				iterations,
				() => {
					const reg = readRegistry(registryDir);
					selectWorkspace(target.projectDir, reg.repositories);
				},
			),
		];

		const mcpSamples: number[] = [];
		const mcpIterations = Math.min(iterations, 3);
		for (let i = 0; i < mcpIterations; i += 1) {
			mcpSamples.push(await mcpColdRoundTrip(target.policyPath));
		}
		mcpSamples.sort((a, b) => a - b);
		metrics.push({
			name: 'mcp cold start + initialize + tools/list + search',
			medianMs: percentile(mcpSamples, 0.5),
			p95Ms: percentile(mcpSamples, 0.95),
			samples: mcpSamples.length,
		});

		const heapUsedDeltaKiB = Math.round((process.memoryUsage().heapUsed - heapBefore) / 1024);
		return {
			docs,
			iterations,
			registryProjects,
			registryLinks: registryProjects * linksPerProject,
			nodeVersion: process.version,
			platform: process.platform,
			arch: process.arch,
			heapUsedDeltaKiB,
			metrics,
		};
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

function parseIntArg(flag: string, raw: string | undefined): number {
	const parsed = Number(raw);
	if (!Number.isSafeInteger(parsed) || parsed < 1) {
		throw new Error(`Expected positive integer for ${flag}.`);
	}
	return parsed;
}

function formatTable(report: BenchReport): string {
	const header = `Lore synthetic benchmark (${report.docs} docs, ${report.iterations} iterations, ${report.nodeVersion} ${report.platform}/${report.arch})`;
	const rows = report.metrics.map(
		(m) =>
			`  ${m.name.padEnd(50)} median ${m.medianMs.toFixed(2).padStart(7)} ms   p95 ${m.p95Ms.toFixed(2).padStart(7)} ms  (n=${m.samples})`,
	);
	return [header, ...rows, `  Heap delta: ${report.heapUsedDeltaKiB} KiB`].join('\n');
}

async function main() {
	const args = process.argv.slice(2);
	let docs: number | undefined;
	let iterations: number | undefined;
	let json = false;
	for (let i = 0; i < args.length; i += 1) {
		const arg = args[i];
		if (arg === '--json') json = true;
		else if (arg === '--docs') docs = parseIntArg('--docs', args[++i]);
		else if (arg === '--iterations') iterations = parseIntArg('--iterations', args[++i]);
		else throw new Error(`Unknown option: ${arg ?? ''}`);
	}
	const report = await runBench({
		...(docs !== undefined && { docs }),
		...(iterations !== undefined && { iterations }),
	});
	process.stdout.write(json ? `${JSON.stringify(report, null, 2)}\n` : `${formatTable(report)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
	await main();
}
