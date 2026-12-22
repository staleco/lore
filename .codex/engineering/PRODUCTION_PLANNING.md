# Planning a Lore milestone

Use the [roadmap](../../docs/developer/plans/roadmap.md) to identify the next supported increment.
Follow the [approval workflow](../../AGENTS.md) before making changes.

1. State the user outcome and current evidence. Distinguish what exists, what is approved and what
   remains a proposal. Preserve milestone order unless a change is explicitly approved.
2. Locate the owning module, policy and decision. Identify existing behavior to reuse. Record any
   conflict with an accepted decision and propose how to resolve it.
3. Break the work into independently reviewable changes. Specify affected files, contract changes,
   synthetic success and denial cases, performance constraints and acceptance evidence.
4. Explain failure behavior and recovery. Include incompatible settings, data loss, misbinding,
   accidental disclosure and migration risks when relevant.
5. Identify separate developer or maintainer actions, including changes to registrations. State the
   stopping condition, what can be verified locally and what requires external evidence.

For a local tool, readiness means an independent checkout, predictable startup, confined operations
and recoverable changes. Do not add hosted infrastructure or invent future CLI behavior to fill a
planning checklist. Mark deliberate deferrals with the reason and the event that would justify
reconsideration. Evaluate implemented behavior using [readiness guidance](PRODUCTION_READINESS.md).
