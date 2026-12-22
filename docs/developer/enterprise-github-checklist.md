# GitHub Enterprise setup checklist (deferred)

> **Deferred — reference only.** This setup is not scheduled, approved or authorized. Do not apply
> these settings or change repositories, billing, identity, environments or Pages configuration from
> this page. It records a future option for Stale Co.; Lore's current GitHub setup stays unchanged.

This checklist assumes **GitHub Enterprise Cloud with personal accounts** rather than managed users.
Members keep their personal identities and contribute to public and private repositories. Managed
users (identity-provider provisioning, private/internal work only) is the alternative and would be a
migration, not a toggle.

## 1. Enterprise shell

- [ ] Confirm enterprise owners, including at least one recovery owner.
- [ ] Separate billing management from repository administration where possible.
- [ ] Require two-factor authentication for all members.
- [ ] Set enterprise repository policies before inviting members:
  - [ ] Restrict repository creation to owners.
  - [ ] Decide whether internal and public visibility are allowed.
  - [ ] Allow private forks; restrict public forks.
  - [ ] Default base permission to read; grant write through teams.
- [ ] Restrict OAuth apps, GitHub Apps and personal access tokens to approved use.
- [ ] Allow only selected actions, require SHA pinning for third-party actions, and default
      `GITHUB_TOKEN` to read-only.
- [ ] Enable audit log streaming and, if licensed, secret scanning, push protection and CodeQL.

## 2. Organization and access

- [ ] Create or link the `staleco` organization to the enterprise.
- [ ] Create teams such as `owners`, `maintainers`, `contributors` and `security`.
- [ ] Invite members by GitHub username. Personal accounts do not use SCIM provisioning.
- [ ] Set member privileges: repository creation, visibility changes, deletion and Pages management.
- [ ] Decide whether to enable SAML SSO per organization before the team grows. This is optional
      with personal accounts and is separate from managed users.
- [ ] Record offboarding as organization and enterprise membership removal, not IdP account
      disabling.

## 3. The `lore` repository

- [ ] Confirm the repository is owned by `staleco` and linked to the enterprise.
- [ ] Protect `main`: require pull requests, passing docs and test checks, no force pushes and no
      deletion.
- [ ] Protect release tags (`v*`) against creation by unreviewed paths and against deletion.
- [ ] Create the `github-pages` environment with deployment branches limited to `main`.
- [ ] Set the repository variable `LORE_DOCS_URL` to the canonical Pages URL, for example
      `https://<owner>.github.io/lore/`.
- [ ] Keep `GITHUB_TOKEN` read-only by default; the workflows already request only the permissions
      they need.
- [ ] Enable Dependabot alerts, secret scanning and push protection.
- [ ] If the container image is published, confirm `ghcr.io` package ownership belongs to the
      organization rather than a personal account.

## 4. Pages and releases

- [ ] Set **Settings → Pages → Source** to **GitHub Actions**.
- [ ] Confirm the `github-pages` environment allows deployments from `main`.
- [ ] Keep [`pages.yml`](../../.github/workflows/pages.yml) release-driven; do not add
      push-to-deploy on ordinary merges.
- [ ] Run a [Release dry run](../guides/github-workflows.md#cut-a-release) before any real release.
- [ ] Verify the published site, version selector, deep links and assets against the assembled
      release.
- [ ] Check Pages visibility deliberately: an organization setting can expose a public site even
      when the repository is private.

## 5. Decisions to make before applying

- [ ] Domain verification, domain-based email enforcement and account claiming.
- [ ] SAML SSO or identity-provider integration.
- [ ] Data residency region. This is difficult to change later and may require a new enterprise.
- [ ] Whether internal-only work ever requires managed users.

## Before any change

Treat every item here as an external, developer-owned change. Applying organization, repository,
billing, identity or Pages settings requires explicit authorization separate from editing this
checklist. Follow the [GitHub Pages guide](../guides/github-pages.md) and the repository's
verification rules when a setup is actually scheduled.
