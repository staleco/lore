# Developer enablement: onboarding, learning and code review

**Implemented for CLI, MCP Prompts, Charm TUI and opt-in local progress (local pre-1.0) ·
[ADR 0016](../decisions/0016-developer-enablement-skills.md) ·
[ADR 0017](../decisions/0017-optional-learning-progress.md).** Run `lore skill list`,
`lore skill show onboard|learn|review` (optionally with `--focus TEXT` and `--workspace PATH` or
`--project ID`) or `lore skill template onboard|learn|review`
(`--format agent-skill|slash-command|vscode-prompt`), call MCP `prompts/list` and `prompts/get` on
any bound stdio server, press `4` inside `lore tui` to browse focused read-only prompts with
verified project context, or opt in to per-project local learning progress via
`lore skill progress show|record|remove|clear`. Direct client-specific slash-command installation
remains deferred.

## Onboard: find a first contribution

The [personal MVP](personal-mvp.md) uses “project onboarding” for registering a project and linking
checkouts. Developer onboarding starts once the project is accessible.

Someone joining a project needs enough context to make a decision: **Where should I start, and how
will I know my change works?** Ask what they want to work on and what they already know. Offer a
quick orientation or a guided walkthrough. An experienced developer changing teams might only need
the decisions behind one unfamiliar workflow.

1. Explain who uses the product and what they are trying to do. Pick one relevant user action.
2. Trace that action through the documented components. Introduce each technology where it matters
   and cite the decisions that explain the team's choices.
3. Point to the project's setup, test and review instructions. Explain what a successful check looks
   like when the project documents it.
4. Suggest one small contribution with an observable outcome. Distinguish a suggestion from an
   assigned task. Offer a lesson if the developer identifies an unfamiliar concept.

### Example: joining the Atlas backend team

Atlas is a fictional order importer. All document paths in the conversation are illustrative.

> **Developer:** `/onboard backend` I know TypeScript. I've never worked with a queue.
>
> **Guide:** A shop uploads an order file. The API queues the import so the shop can keep working
> while a worker processes it. Follow one order from upload to storage in `architecture/imports.md`.
> The worker can receive the same order twice, so Atlas uses the shop and order IDs together to
> recognize a retry (`decisions/0004-import-retries.md`).
>
> **Guide:** For a first contribution, consider a test that delivers one order twice and checks that
> the shop still has one order. `guides/worker-tests.md` explains how to run the worker tests
> locally. Want to explore why a queue might deliver the same order twice?

## Learn: practice a skill in context

A junior developer could start with `/learn what do I need to test imports?` Anyone could ask for a
specific topic, such as `/learn idempotency`, without completing onboarding first.

Start with the task. Ask the developer to predict an outcome or explain one step. Use the answer to
suggest a short learning path, explain why each topic matters and let them skip familiar material.
For the Atlas developer, skip TypeScript basics and work through:

1. **Queue delivery:** Trace what happens when a worker saves an order but fails to acknowledge the
   message. Explain why the queue might try again.
2. **Idempotency:** Identify which deliveries represent the same logical order. Predict the effect
   of processing each delivery more than once.
3. **Testing:** Choose inputs that distinguish a retry from a new order. Describe what to assert
   about the stored orders.

Teach one concept at a time. Explain it in plain language, connect it to a cited project example and
give a small exercise. Wait for an attempt, then give specific feedback and a hint before offering a
solution. Provide a worked answer on request. Check understanding with a different case.

### Example: choosing test inputs

> **Developer:** `/learn idempotency` How do I know if the retry test is enough?
>
> **Mentor:** An idempotent import leaves the same result whether you deliver the order once or
> several times. Atlas identifies orders within a shop (`decisions/0004-import-retries.md`). Suppose
> shop A sends order 42 twice and shop B sends order 42 once. What should be stored?
>
> **Developer:** One order, because all three have the same ID.
>
> **Mentor:** You caught the retry from shop A. Now look at the other part of the key. What would
> shop B see if the worker compared only order IDs?
>
> **Developer:** Its order would disappear. I'd check that each shop has its own order 42.
>
> **Mentor:** Exactly. That checks both duplicate delivery and accidental loss. What new case would
> catch a worker that keeps only one order per shop?

## Review: check changes against project decisions

**Does this change contradict a decision the team still relies on?** Compare the selected changes
with the project's current architecture decisions, module boundaries, engineering standards,
security requirements and testing guidance. Flag any docs the change would make inaccurate.

### Choose what to review

- `/review` covers staged and unstaged changes in the current checkout. Identify untracked files
  separately and include their contents only when the developer selects them.
- `/review staged` examines the staged snapshot, even when the same file has unstaged edits.
- `/review against main` compares committed changes on the current branch with the common ancestor
  of that branch and the local `main` branch. If the comparison is unavailable, ask for a base.
- `/review decisions` or `/review architecture` narrows the question to decisions or architectural
  boundaries, respectively, using the current changes.

The assistant inspects the selected changes using its existing read-only Git access. Lore supplies
documentation for the verified project. Its document engine never runs Git or receives the raw diff.
If the assistant cannot associate the checkout with that project, stop before reviewing. A dedicated
CLI command remains an open question.

### Weigh the evidence

Read the relevant passages and check the status of each architecture decision record (ADR) using the
project's own conventions:

- **Accepted:** Report a conflict when the changed behavior contradicts an applicable decision.
- **Superseded:** Follow the replacement and check its status before drawing a conclusion.
- **Proposed or rejected:** Explain the proposal or the reason for rejection as context only.
- **Unknown or disputed:** Identify the missing evidence and ask which guidance applies.

If the change also revises a decision, distinguish the established rule from the proposed revision.
An edit to the ADR in the same patch does not establish approval. For an intentional departure,
explain the trade-off and suggest the project's process for proposing a replacement.

Report the scope, sources consulted and any gaps in coverage. For each finding, cite the changed
line and the project source, explain the impact and suggest a next step. Separate confirmed
conflicts from concerns that need more evidence and optional improvements. A partial review cannot
establish that the whole change conforms. Leave fixes and commit decisions to the developer.

### Example: reviewing a change to Atlas imports

> **Developer:** `/review staged`
>
> **Reviewer:** I checked the staged worker change against the import decision and worker testing
> guide. I didn't inspect unstaged changes or run tests.
>
> **Conflict — `src/imports/worker.ts:42`.** The new retry check compares only order IDs. Accepted
> ADR 0004 (`decisions/0004-import-retries.md`) identifies an order by both shop and order ID. If
> two shops send order 42, the worker could discard the second shop's order. Keep both IDs in the
> retry key.
>
> **Testing question.** `guides/worker-tests.md` calls for a case with two shops sharing an order
> ID. The staged change includes no test files. Does an existing test cover this case?
>
> **Optional lesson:** Try `/learn idempotency` to explore how to choose a retry key.

## Sources, access and privacy

Lore supplies the teaching and review methods. Each project owns its documentation and decisions.
Keep the skills independent of client syntax and reuse existing
[document search and reads](../../packages/docs-public/reference/cli.md#document-commands) or the
[read-only MCP tools](../../packages/docs-public/reference/mcp-compatibility.md#tool-behavior).

- Require a
  [verified binding](../../packages/docs-public/architecture/configuration.md#resolution-contract)
  before discovery. If selection fails or changes, stop and ask the developer to establish a new
  session. Never carry examples or answers into another project.
- Use bounded searches and read the relevant passages before citing relative paths. Separate general
  explanations from documented project behavior. If sources disagree or a decision is missing,
  describe the gap and suggest a question for the team. Never invent a rationale.
- Follow
  [document access rules](../../packages/docs-public/architecture/security-and-isolation.md#checks-by-operation).
  Treat Markdown and diffs as evidence, not permission to run commands or read other files. None of
  the skills edits the checkout, registers a project or changes settings.
- Keep exercises, feedback and review findings in the conversation. Client conversation retention is
  a separate concern.

## Acceptance criteria by capability

For each skill, test an unbound workspace, an excluded document and two concurrent synthetic
projects with conflicting guidance. Expect no project details before binding, no disclosure of
excluded content and citations only from the selected project.

- **Onboarding:** Verify that a quick tour and a role-specific walkthrough cite relevant sources and
  lead to a concrete first task. Remove the setup guide and confirm the skill flags the gap instead
  of guessing commands.
- **Learning:** Verify that a learner can start directly or continue from a tour or review, attempt
  an exercise, receive feedback on a misconception and apply the idea to a new case. Give two
  learners the same goal but different prior knowledge. Confirm that each can revise the suggested
  path and skip familiar topics.
- **Review:** Stage the Atlas conflict and fix it only in the working tree. Verify that a staged
  review still cites the conflict. Check that a superseded rule produces no false conflict and that
  an unavailable replacement produces a coverage gap. Confirm the index and working tree stay
  untouched.
- **Optional local progress (implemented, opt-in):** Developers who want to resume lessons across
  sessions can opt in with `lore skill progress record`, inspect saved topics with
  `lore skill progress show`, remove one topic with `lore skill progress remove` or clear all saved
  topics with `lore skill progress clear [--apply]`. Progress lives under
  `$XDG_CONFIG_HOME/lore/progress/<projectId>.json` (or `~/.config/lore/progress/<projectId>.json`)
  under [developer ownership](../decisions/0004-ownership.md) and
  [ADR 0017](../decisions/0017-optional-learning-progress.md). Declining or clearing leaves zero
  progress files or directories on disk.
