---
number: '0001'
title: Independent, local-first platform
date: '2026-12-14'
status: accepted
---

# Independent, local-first platform

## Context

An application and a library can live in different repositories while relying on the same design
decisions. Copying the decisions creates divergent histories. Deploying a shared service also adds
operational and data-handling requirements to local development.

## Decision

Maintain Lore independently under Stale Co. Read authoritative project files in place through
short-lived local processes. Keep changes in the owning working tree for human review. Core use
requires no daemon, remote service, synchronization, telemetry or persistent index.

## Consequences

Documentation stays versioned with its project. The developer must have access to the selected
checkout and account for its active branch. Lore's development and checks must succeed without any
adopter checkout. Hosting, remote access and multi-user operation require separate decisions.
