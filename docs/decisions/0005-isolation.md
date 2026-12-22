---
number: '0005'
title: Session isolation and filesystem confinement
date: '2026-12-14'
status: accepted
---

# Session isolation and filesystem confinement

## Context

Clients can start processes from a directory unrelated to the open repository. Guessing a default
could expose private category names during initialization, even without a document read.

## Decision

Require a trusted, unambiguous binding before discovery. Fix the project, canonical root, policy and
access mode for the session. Default new registrations to read-only. Apply the
[same confinement rules](../../packages/docs-public/architecture/security-and-isolation.md) to
discovery, direct access and mutations. Tool arguments cannot select a different root.

## Consequences

Unverified clients require an explicit developer binding or must remain unsupported. A change of
authority requires a new session. Tests must demonstrate that two simultaneous sessions with
different policies cannot disclose or modify one another's data.
