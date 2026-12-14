---
name: pr
description: "Use when writing or updating a PR description."
---

When updating a PR, read its current body first. Preserve relevant rationale, issue links, and upgrade notes. Read the full PR diff using its actual base and head, then revise any claims that later commits have changed.

Keep the opening to 1–3 plain sentences. For `highcharts/highcharts` PRs labeled `Changelog: Feature` or `Changelog: Bugfix`, write a complete release-note sentence on the first physical line because the changelog reads only that line for the entry. For tooling changes, name the effect on developers, reviewers, or CI. Use terms from `GLOSSARY.md` when present.

```markdown
<Explain what changes for the affected audience and why.>

<Include one small visual when it explains the change more clearly than prose.>
<For changes with distinct reasons, use bullets or a table. Link the main affected file on GitHub and any related issue or security alert.>

## Test plan

<List checks that still need a human reviewer. Give steps and expected results. Omit this section when no manual checks remain.>

## Evidence

<For each check actually run, state the result and what it covered. If later commits changed that behavior, give the rerun result or say which behavior the earlier run left unverified. Omit this section if no checks were run.>

## Risk

- **Easy to undo?** <Yes — safe to revert / No — explain what cannot be undone, such as a data migration, published API, or deleted data.>
- **What it could affect:** <Plain, short list of areas or users that could break.>

## Follow up

<List required post-merge tasks for the assignee or maintainer as a checklist. Omit this section when none remain.>
```

Check that the opening stands on its own and that the summary or Risk section accounts for every user-visible change.
