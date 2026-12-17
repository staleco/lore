import type { AdrPolicy } from '../../policy/types.ts';

const BUCKET_LABEL_WIDTH = 3;

/** Extract a decision number from a filename within the configured decision subtree. */
export function decisionNumber(path: string, adr: AdrPolicy): number | undefined {
	if (!path.startsWith(`${adr.directory}/`)) return;
	const digits = /(?:^|\/)(\d+)-[^/]+\.md$/i.exec(path)?.[1];
	if (digits?.length === adr.digits) return Number(digits);
}

/** Advance a running maximum across visible paths, ignoring non-decision files. */
export function highestDecision(highest: number | undefined, path: string, adr: AdrPolicy) {
	const number = decisionNumber(path, adr);
	if (number === undefined) return highest;
	return highest === undefined ? number : Math.max(highest, number);
}

function bucket(number: number, adr: Extract<AdrPolicy, { bucketSize: number }>) {
	const size = adr.bucketSize;
	const start =
		adr.firstBucketStartsAtZero && number <= size ? 0 : Math.floor((number - 1) / size) * size + 1;
	const end = start === 0 ? size : start + size - 1;
	const label = (value: number) => String(value).padStart(BUCKET_LABEL_WIDTH, '0');
	return `${adr.directory}/${label(start)}-${label(end)}`;
}

/** Preview the next available filename prefix. This does not reserve an identifier. */
export function nextDecision(highest: number | undefined, adr: AdrPolicy) {
	const format = (value: number) => String(value).padStart(adr.digits, '0');
	const next = (highest ?? 0) + 1;
	if (next >= 10 ** adr.digits) throw new Error('Decision number space exhausted.');
	const nextNumber = format(next);
	const bucketDirectory = adr.bucketSize === null ? null : bucket(next, adr);
	return {
		highestNumber: highest === undefined ? null : format(highest),
		nextNumber,
		bucketDirectory,
		suggestedPathPrefix: `${bucketDirectory ?? adr.directory}/${nextNumber}-`,
	};
}
