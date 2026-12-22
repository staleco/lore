# Security

Lore's planned local process runs with the developer's filesystem privileges. A client must receive
only the access granted to its bound documentation root. See the
[isolation model](packages/docs-public/architecture/security-and-isolation.md) for the required
checks.

## Report a concern privately

Contact a Stale Co. maintainer through a private channel. Use GitHub private vulnerability reporting
if it is enabled for this repository. Keep sensitive reports out of public issues and pull requests.

Include the affected revision, platform, Node.js version, access mode, expected boundary and
observed behavior. Reproduce with a disposable synthetic project when possible. Omit real
documentation, credentials, absolute workstation paths and client configuration dumps.

If a client displays the wrong project or grants unexpected access, stop that session. Preserve the
previous registration and review the affected working tree before reconnecting. Restoring a client
configuration must never reset document changes.
