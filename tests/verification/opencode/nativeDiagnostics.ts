/** Match only known runtime signatures. A match is a clue, not evidence of a denial. */
function runtimeIssue(prefix: string) {
	if (/^node\[\d+\]: pthread_create:/.test(prefix)) return 'runtime-thread';
	if (/^Failed to initialize (?:uv )?loop\b/.test(prefix)) return 'runtime-loop';
	if (/^Warning: Failed to load (?:system )?CA certificates off thread:/.test(prefix))
		return 'node-warning';
	if (/^[ \t#]*Assertion failed:/m.test(prefix)) {
		if (/\buv_thread_create\(/.test(prefix)) return 'runtime-thread';
		if (/\buv_loop_init\(/.test(prefix)) return 'runtime-loop';
		return 'runtime-fatal';
	}
	if (
		/^(?:Failed to initialize V8 Context|Failed to create new Isolate)\b/.test(prefix) ||
		/^[ \t#]*Failed to reserve virtual memory for CodeRange\b/m.test(prefix)
	)
		return 'runtime-v8';
	if (
		/^[#\s]*(?:FATAL ERROR:|Fatal error in |Fatal \w+ out of memory:|libc\+\+abi:)/.test(prefix) ||
		/^----- Native stack trace -----/.test(prefix)
	)
		return 'runtime-fatal';
}

/** Look for the operation in the error header, never infer it from a path or stack frame. */
function filePermission(prefix: string) {
	const header =
		/^(?:Error: )?(?:EPERM: operation not permitted|EACCES: permission denied), (\w+)\s/m;
	switch (header.exec(prefix)?.[1]) {
		case 'lstat':
			return 'node-lstat';
		case 'stat':
			return 'node-stat';
		case 'open':
			return 'node-open';
		case 'realpath':
			return 'node-realpath';
	}
}

/** Only return fixed categories. No captured text is copied into the report. */
export function stderrIssue(bytes: Buffer) {
	const prefix = bytes
		.toString('utf8')
		.trimStart()
		.replace(/^\/usr\/bin\/sandbox-exec:/, 'sandbox-exec:');
	if (/^sandbox-exec: exec(?:vp|ve)?\b/.test(prefix)) return 'sandbox-exec';
	if (/^sandbox-exec: sandbox_apply\b/.test(prefix)) return 'sandbox-apply';
	if (/^sandbox-exec: (?:.*syntax error|.*unbound variable|line \d+:)/i.test(prefix))
		return 'sandbox-profile';
	if (prefix.startsWith('sandbox-exec:')) return 'sandbox-stderr';
	if (/^(?:dyld(?:\[\d+\])?:|Library not loaded:)/.test(prefix)) return 'loader-stderr';
	if (/^\(node:\d+\)\s+\w*Warning:/.test(prefix)) return 'node-warning';
	const runtime = runtimeIssue(prefix);
	if (runtime) return runtime;
	if (/^(?:\d{4}-\d\d-\d\d [\d:.]+ )?(?:\/[^\r\n]*\/)?node(?:\[\d+(?::\d+)?\]|:)/.test(prefix)) {
		if (/\b(?:EACCES|EPERM)\b/.test(prefix)) return filePermission(prefix) ?? 'node-permission';
		return 'node-stderr';
	}
	if (/^(?:Error: )?(?:EACCES|EPERM|Operation not permitted|Permission denied)\b/i.test(prefix))
		return filePermission(prefix) ?? 'permission';
	return 'stderr';
}
