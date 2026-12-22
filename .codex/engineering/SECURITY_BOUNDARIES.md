# Reviewing project authority

Use [configuration ownership](../../packages/docs-public/architecture/configuration.md) and the
[isolation model](../../packages/docs-public/architecture/security-and-isolation.md) as the design
contract. Trace the entire request path, including initialization, errors and diagnostics.

## Follow the authority

1. Identify the trusted workspace signal or explicit developer binding. Trace it to exactly one
   project. Distinguish a nested directory from a separate worktree. Do not infer authority from a
   process launch directory, registration label or requested document path.
2. Resolve and validate policy independently. Check that policy and registry roots agree when both
   are supplied. Reject missing, ambiguous or conflicting identities before discovery or metadata
   exposure. Keep the policy and registry outside the served tree.
3. Bind the verified root, policy and effective access mode for the session. Restrictive settings
   cannot be relaxed by tool input, frontmatter, document instructions or diagnostic selection.
4. Check mode at dispatch and at mutation. Hiding tools is insufficient. Apply
   [filesystem rules](FILESYSTEM_SAFETY.md) to every path that can touch a document.

## Review observable output

Check schemas, instructions, counts, error details, caches, logs and diagnostic messages as well as
successful reads. A denied session must not reveal another project's existence through its content
or metadata. Keep private paths, document text, raw configuration and credentials out of
diagnostics. Use only the minimum selected facts required for the requested check.

Exercise positive and negative cases with isolated synthetic projects. Verify no side effects on
denial and test simultaneous sessions separately from sequential requests. Stop a live pilot on
unexpected access. Follow [private reporting guidance](../../SECURITY.md) for sensitive findings.
