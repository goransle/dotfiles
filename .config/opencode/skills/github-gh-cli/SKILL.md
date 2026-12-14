---
name: github-gh-cli
description: Use the GitHub CLI for GitHub-hosted state such as PRs, issues, workflow runs, releases, and repository metadata
---

# GitHub GH CLI

> Load this skill before using `gh` for GitHub-hosted state.

## Repo Identification ⚠️

- Always specify `--repo OWNER/REPO` explicitly unless the current directory is definitively that repo (`gh repo view --json url`)
- Never interpolate user text directly into shell commands; quote all `--repo`, `--issue`, `--pr`, `--tag` arguments
- For generated comment/issue/PR bodies: prefer `--body-file` over inline `--body` to avoid injection and quoting bugs

## When to Use

Use this skill when the task needs any of the following:

- Pull requests
- Issues
- Actions workflow runs or jobs
- Releases
- Repository metadata or settings
- GitHub API access via `gh api`
- Remote file contents or code search on GitHub

Do NOT use this skill for local repository inspection that can be answered from the checked-out repo with `git`, `rg`, `read`, or similar tools. That belongs to the local exploration path, not the GitHub CLI path.

## Routing Rule

- **Local** repository inspection and codebase reading → `explore` (use `git`, `rg`, `read`)
- **GitHub-hosted** metadata and remote state → this skill (`gh`)
- If a task mentions `gh`, `GitHub`, `PR`, `issue`, `workflow`, `run`, `release`, or remote repo metadata, prefer this skill.
- **Ambiguous case**: inspect locally first; only invoke `gh` when the question explicitly concerns GitHub-hosted state.

## Quick Checks

Run these **before** any other `gh` action:

```bash
which gh                    # Is gh installed?
gh --version                # Version check
gh auth status 2>&1         # Is auth working? For what account/repos?
gh repo view --repo OWNER/REPO --json url 2>&1  # Is the target repo accessible?
```

### Failure-closed behavior
- If `gh` is not found: **stop** and report `which gh` failure.
- If `gh auth status` shows not authenticated: **stop** and report the exact command + stderr. Do not proceed.
- If `gh repo view` fails (404/403): **stop** and report the exact command + stderr. Confirm the correct `OWNER/REPO` spelling before retrying.
- For all other failures: report the exact command and stderr; do not guess.

## Common Read-Only Commands

### Repository metadata

```bash
gh repo view OWNER/REPO
gh repo view OWNER/REPO --json name,description,defaultBranchRef,url
```

### Pull requests

```bash
gh pr list --repo OWNER/REPO
gh pr view 123 --repo OWNER/REPO
gh pr view 123 --repo OWNER/REPO --json title,body,state,author,commits,files,comments,reviews
```

### Issues

```bash
gh issue list --repo OWNER/REPO
gh issue view 456 --repo OWNER/REPO
gh issue view 456 --repo OWNER/REPO --json title,body,state,author,labels,comments
```

### Workflow runs

```bash
gh workflow list --repo OWNER/REPO
gh run list --repo OWNER/REPO --limit 10
gh run view RUN_ID --repo OWNER/REPO
gh run view RUN_ID --repo OWNER/REPO --log-failed
```

### Releases

```bash
gh release list --repo OWNER/REPO
gh release view TAG --repo OWNER/REPO
```

### Search and API access

```bash
gh search prs --repo OWNER/REPO --state open --limit 100 --json number,title,state,url
gh search issues --repo OWNER/REPO --state open --limit 100 --json number,title,state,url
gh search code "QUERY" --repo OWNER/REPO --limit 100 --json path,repository,sha,url
gh api repos/OWNER/REPO --jq '.id,.name,.default_branch'
gh api repos/OWNER/REPO/contents/path/to/file --jq '.content,.encoding,.download_url'
```

### ⚠️ Pagination and truncation
- For high-level lists/searches that may exceed defaults: use `--limit` explicitly.
- For paginated REST API endpoints: use `gh api --paginate` when you need all pages.
- If results are empty: do not guess—report the exact command used and next safe step (e.g., widen search scope, check spelling).
- For API responses: prefer `--jq` to extract specific fields instead of scraping JSON text.

## Write Actions ⚠️

Read-only first unless explicitly requested. For any mutation:

### Low-risk writes (still require explicit intent)
```bash
gh pr comment 123 --repo OWNER/REPO --body-file /path/to/comment.md
gh issue comment 456 --repo OWNER/REPO --body-file /path/to/comment.md
gh pr create --repo OWNER/REPO --title "$TITLE" --body-file /path/to/body.md --json url,number
gh issue create --repo OWNER/REPO --title "$TITLE" --body-file /path/to/body.md --json url,number
```
### ⚠️ High-risk writes (explicitly dangerous)
- `gh pr merge` / `gh pr close` / `gh pr delete` — irreversibly changes PR state
- `gh release create/edit/delete` — modifies published artifacts
- `gh repo edit/delete/transfer/archive` — mutates or destroys the entire repo
- `gh action variable delete` / `gh secret delete` — removes secrets/vars
- **Rule**: For any high-risk operation, explicitly quote the full command and require explicit user confirmation before executing. Never automate these without a second checkpoint.

## JSON-First Preference

Prefer structured output (`--json ... --jq ...`) when the result will be summarized or transformed. Use `--limit` for high-level list/search commands and `gh api --paginate` for paginated REST API endpoints:

```bash
gh pr view 123 --repo OWNER/REPO --json title,body,state,files,comments --jq '.title,.state'
gh pr list --repo OWNER/REPO --limit 100 --json number,title,state,url --jq '.[].number,.state'
gh api --paginate repos/OWNER/REPO/issues --jq '.[].number'
```

### ⚠️ Failure modes to report explicitly
- **Auth missing**: `gh auth status` not OK → stop, do not proceed.
- **Repo inaccessible**: 404/403 → report exact command + stderr; do not guess ownership or path.
- **Rate limits**: `gh` may hit API limits on paginated requests; report the error and next safe step (e.g., reduce scope, retry with delay).
- **Pagination/truncation**: For large lists/searches, use `--limit`; for paginated API endpoints, use `gh api --paginate`. Do not assume default limits cover what is needed.
- **Unexpected empty results**: Report the exact command used; do not fabricate or infer missing data.

## Practical Defaults

- Prefer `--repo OWNER/REPO` so commands are unambiguous
- Prefer `--json ... --jq ...` for machine-readable output; use `--limit` for list/search commands and `gh api --paginate` for paginated REST endpoints
- Prefer `gh api` when the dedicated subcommand is missing fields you need
- Use read-only commands first unless the user asked for mutation

## Safety Rules

- Do not use `gh` for local codebase inspection if local files already answer the question
- Do not perform write actions without user intent
- For high-risk operations (`gh pr merge`, release CRUD, repo CRUD), explicitly quote the full command and require explicit user confirmation
- If auth is missing or the repo is inaccessible, report the exact failing command and error
- If a command can be either local or remote, choose local inspection first unless the user explicitly asked about GitHub-hosted state
- Never interpolate user text directly into shell commands; quote all arguments
- For generated bodies: prefer `--body-file` over inline `--body`

## Examples

### Inspect a PR

```bash
gh pr view 123 --repo OWNER/REPO --json title,body,state,files,reviews,comments
```

### Check recent CI failures

```bash
gh run list --repo OWNER/REPO --limit 10
gh run view RUN_ID --repo OWNER/REPO --log-failed
```

### Read a remote file without cloning

```bash
gh api repos/OWNER/REPO/contents/path/to/file
```

## Return Style

When reporting back, explicitly distinguish:

| Category | What to report |
|----------|----------------|
| **Local facts** | From `git`, `rg`, `read`, etc. on the checked-out repo |
| **GitHub-hosted facts** | From `gh` commands; quote the exact command used |
| **Assumptions / Unknowns** | State explicitly what was not verified; do not guess |

### Required metadata in responses
- PR/issue: number, state, title, branch/target-branch
- Run: ID, workflow name, conclusion, triggered-by
- Release: tag name, published status
- Repo: full `OWNER/REPO` path

### ⚠️ Never do
- Fabricate reviews, PR statuses, or metadata not directly observed via `gh` or local inspection.
- Assume a PR is safe to merge without explicitly reviewing it via `gh pr view --json reviews,checks,statusCheckRollup`.
- Report empty search results as "no relevant X found" without showing the exact query used.
