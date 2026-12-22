---
number: '0004'
title: Project and developer ownership
date: '2026-12-14'
status: accepted
---

# Project and developer ownership

## Context

Teams share writing conventions and decision history. Individual developers have different checkout
paths, worktrees, clients and access needs. A global policy would flatten those differences; a
committed machine registry would leak local state.

## Decision

The project owns its documents and a policy outside the served root. The developer owns mappings,
access mode and registrations outside the repositories. Lore owns validation and
[resolution](../../packages/docs-public/architecture/configuration.md). Resolve relative roots from
the policy file and require agreement with any separately configured root.

## Consequences

Projects can share an engine without sharing document rules. Moving a checkout may require a local
mapping update. Removing a mapping must never delete documents or modify a repository. Tests must
exercise policies from unrelated working directories.
