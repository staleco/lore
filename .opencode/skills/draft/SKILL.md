---
name: draft
description: Inspect git diff and status to draft a Conventional Commit message without staging or committing files
---

## Goal

Generate a clean, accurate Conventional Commit message summarizing git changes without modifying
repository state.

## Strict Constraints

- **Never create the commit.** Do NOT run `git commit`, `git add`, `git push`, `git reset`, or any
  state-modifying git command.
- Only run read-only inspection commands (`git status`, `git diff`, `git diff --cached`, `git log`).
- If Git metadata or repository access is unavailable, disclose the missing evidence clearly instead
  of inventing a diff.

## Workflow

1. **Determine Inspection Scope** based on user arguments:
   - **If `staged` is specified** (e.g., `/draft staged` or `draft staged`): Run `git diff --cached`
     only. Ignore unstaged and untracked files. If nothing is staged, inform the user and stop.
   - **Otherwise** (e.g., `/draft` or messages beginning with `draft`): Run `git status`,
     `git diff`, and `git diff --cached`. Account for relevant untracked files (read them if needed
     to understand new additions).
   - Treat any additional text in the prompt as extra context for the summary.
2. **Check Repo Style:** Run `git log -n 5 --oneline` (if available) to match existing repository
   scope conventions.
3. **Format the Commit Message:**
   - Use Conventional Commits: `type(scope): imperative summary`, **at most 72 characters** for the
     subject line.
   - Use **only one scope** (never list multiple or comma-separated scopes; choose the single
     primary scope when changes span multiple areas).
   - Treat `release` as a protected scope reserved for release commits
     (`.github/workflows/release.yml`); **never use `release` as the scope** in a draft commit
     message.
   - Follow the subject line with a blank line and high-level, outcome-focused bullet points
     (`- ...`) summarizing behavior and intent rather than enumerating file paths (do not use
     paragraphs).
   - Keep **each bullet point on a single line with no continuation indents**.
4. **Output:** Return the draft in **one copyable fenced code block** (` ```text `), with no
   `git commit` command.
