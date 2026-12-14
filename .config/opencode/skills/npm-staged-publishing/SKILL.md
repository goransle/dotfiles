---
name: npm-staged-publishing
description: "Use when creating or auditing npm publishing, staged publishing, trusted publishing, or npm deploy GitHub Actions workflows, especially workflows that publish through npm OIDC and require a later approval stage."
---

# npm staged publishing

Use this skill for the npm-specific release decisions in a GitHub Actions workflow. Load and follow [`github-actions`](../github-actions/SKILL.md) for action pinning, permissions, trigger security, expression safety, and `actionlint`; do not duplicate that skill's generic mechanics here.

1. **Inspect the package.** Read the repository's workflow conventions, package manifest, lockfile, package-manager metadata, release scripts, and existing publish workflow. Derive the package name, version source, supported Node/npm versions, build command, package contents, and registry/access policy from the repository. Completion criterion: every value the workflow needs has a repository source or an explicitly recorded question.

2. **Choose the release trigger and channel.**
   - Define the supported events and branch/tag policy. For each event, name the two revision sources and fetch both before diffing. Fail closed if either revision is unavailable or the base is an all-zero `before` SHA; staging requires a comparable base.
   - Use the repository-defined package name and version. Gate on the actual version change between the revisions, not only a path filter.
   - Query the exact version, for example with `npm view "$PACKAGE_NAME@$PACKAGE_VERSION" version --json`. Only an authoritative not-found response means unpublished. Skip an existing version; treat timeouts, authentication failures, malformed responses, and other registry errors as ambiguous and fail closed.
   - Keep npm's default stable `latest` channel when no tag is supplied. Use `next` or another prerelease channel only when explicitly requested by the user or repository policy; preserve the request and ask if it is ambiguous.
   - Completion criterion: every trigger has explicit revision, version-change, exact-version, failure, and channel behavior.

3. **Use trusted publishing.**
   - Grant the minimum GitHub OIDC permission (`id-token: write`). Match npm's trusted-publisher metadata exactly: owner/org, repository, workflow filename without `.github/workflows/`, optional GitHub environment, and allowed action `npm stage publish`.
   - Give the final stage command no publish credential (`NPM_TOKEN`, `NODE_AUTH_TOKEN`, or equivalent). A private-dependency install may use only a least-privileged, read-only credential for that install.
   - Record the exact external npm configuration and later-stage approval prerequisite; the workflow creates neither.
   - Completion criterion: the workflow has minimum OIDC access, exact trusted-publisher constraints, and explicit external prerequisites.

4. **Check runtime prerequisites.**
   - Require npm >=11.15.0 and Node >=22.14.0. Repository runtime metadata, support policy, and package-manager constraints take precedence; recommend Node 24 or newer only when compatible.
   - Select a compatible runtime and verify `node --version` and `npm --version` in the job.
   - Completion criterion: both staged-publishing minimums and all repository constraints are satisfied.

5. **Verify before staging.**
   - After the change and existence gates, install with the declared package-manager convention, run the real repository build, and inspect the package manager's pack dry-run file list.
   - Run `npm pack --json --foreground-scripts=false`. With repository-available JSON tooling, capture its `filename` tarball path as `PACKED_TARBALL`.
   - Validate that exact tarball's `name` and `version` fields against the exact package name and version used in the registry gate.
   - Keep that verified tarball for staging; do not repack the working tree.
   - Completion criterion: install, build, file-list, and exact tarball metadata checks run only for a new, unpublished version and all pass.

6. **Stage and hand off.**
   - Make `npm stage publish "$PACKED_TARBALL"` the final release operation, using the exact verified tarball as its package spec and preserving the selected channel and access policy. Do not replace it with immediate `npm publish`.
   - Run the YAML, expression, gate, and complete-diff checks required by `github-actions`. Exercise only non-publishing checks.
   - State that npm's later stage approval is required before the release becomes available.
   - Completion criterion: validation passes without publishing, and the workflow identifies the verified tarball-bound stage command and approval hand-off.

Keep the workflow repository-specific: do not copy project names, branches, action SHAs, lockfile assumptions, or a runtime version as universal defaults. Prefer omission to speculative inputs, jobs, tags, or fallback behavior.
