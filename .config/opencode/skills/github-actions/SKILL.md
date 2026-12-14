---
name: github-actions
description: "Use when editing, creating, auditing, or validating GitHub Actions workflows or local actions, including pinning or updating `uses:` references and workflow security."
---

# GitHub Actions

Use this skill for local `.github/workflows/*.yml`, `.yaml`, `action.yml`, and `action.yaml` changes. For GitHub-hosted state, pull requests, runs, releases, or `gh` preflight, follow `github-gh-cli`.

## Operating procedure

1. **Enumerate** the affected files and references.
   - Read the repository's workflow conventions first.
   - Inspect every `.github/workflows/*.yml` and `.yaml` file in scope.
   - Locate every `uses:` reference, including `steps[*].uses`, `jobs.<job_id>.uses`, and nested steps in composite local actions.
   - Completion criterion: every affected workflow, local action, and remote reference is listed before editing.

2. **Resolve** the intended release from the upstream action repository.
   - Treat "latest" as a release-selection task. Use the requested version, an existing verified version comment, or the upstream release history; do not infer it from API result order.
   - For `gh` commands, follow `github-gh-cli`'s preflight and failure-closed rules.
   - Resolve the exact tag and inspect its returned object type. Dereference annotated tag objects to their commit SHA.
   - Completion criterion: the intended release, upstream repository, and verified 40-character commit SHA are recorded.

3. **Harden** the workflow while preserving its intended behavior.
   - Start with least privilege:
     ```yaml
     permissions:
       contents: read
     ```
     Add only the job-level permissions the workflow requires.
   - Treat pull-request fields, branch names, labels, issue text, and other event data as untrusted. Pass them through action inputs or environment variables, then quote shell variables.
   - Keep privileged triggers such as `pull_request_target` and `workflow_run` separate from untrusted checkout and artifacts.
   - Review secrets, self-hosted runners, and cloud credentials; prefer short-lived OIDC credentials where supported.
   - Completion criterion: permission, trigger, input, runner, and credential changes have an explicit security rationale.

4. **Edit** references and workflow content.
   - Pin remote actions and reusable workflows to the verified full commit SHA.
   - Pin Docker images by digest where the reference syntax supports it.
   - Keep local `./` action and workflow references local, but inspect their metadata and nested remote references.
   - Retain a version comment only when it matches the verified release tag. Use a placeholder in generic examples rather than inventing a version.
   - Completion criterion: every changed remote reference is immutable, every retained version comment is verified, and intended workflow behavior is preserved.

5. **Validate** the result.
   - Run the repository's documented workflow checks.
   - Run `actionlint` when it is available, and parse changed YAML when no specialized checker exists.
   - Review the complete diff, including permissions, triggers, expressions, secrets, and every changed `uses:` reference.
   - Completion criterion: the available validator succeeds and the diff contains no unresolved reference, syntax, or security issue.

6. **Report** the change without adding repository side effects.
   - Include changed paths and line ranges, old and new action references, verified tag comments, validation results, security notes, and unknowns.
   - Create a commit or pull request only when the user explicitly requests it.
   - Completion criterion: the report contains evidence for every changed reference and every validation result.

## Workflow shape

Workflow files live in `.github/workflows/`:

```yaml
name: Workflow Name
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: owner/action@<40-character-commit-sha>  # vX.Y.Z
      - uses: ./path/to/local/action
```

Use the full commit SHA for remote actions and reusable workflows. The local `./` form is resolved from the repository root and is governed by the local action or workflow metadata.

## Resolving action versions

The upstream action repository is the source of truth. When the exact tag is unknown, list matching tags:

```bash
gh api repos/actions/checkout/git/matching-refs/tags/ \
  --jq '.[] | {ref, type: .object.type, sha: .object.sha}'
```

Resolve a known tag:

```bash
gh api repos/OWNER/ACTION/git/ref/tags/TAG \
  --jq '.object | {type, sha}'
```

The exact-tag endpoint returns either a commit object or an annotated tag object. When `type` is `tag`, dereference the returned tag-object SHA:

```bash
gh api repos/OWNER/ACTION/git/tags/TAG_OBJECT_SHA \
  --jq '.object.sha'
```

Use the resulting commit SHA only when it came from the upstream action repository and has 40 hexadecimal characters. A tag comment is useful for maintenance, but it is evidence only when it matches the tag used for resolution.

## Local action metadata

Local actions require `action.yml` or `action.yaml` in the referenced directory. `name`, `description`, and `runs` are required; `inputs` and `outputs` are optional.

- JavaScript actions use `runs.using: node20` or `node24` and require `runs.main`.
- Docker actions use `runs.using: docker` and define their container image.
- Composite actions use `runs.using: composite` and define `runs.steps`.

See [GitHub action metadata syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax) for the type-specific fields.

## Failure modes

- **Missing `gh` or authentication failure:** report the exact command and error, following `github-gh-cli`'s failure-closed behavior.
- **Action or tag not found:** report the exact upstream repository and tag attempted.
- **Annotated tag:** report that the tag object was dereferenced and record both SHAs.
- **Empty tag results:** report the exact lookup command; do not infer or fabricate a version or SHA.
- **Validation failure:** report the validator, command, and diagnostic verbatim.

## Return style

| Category | Report |
|----------|--------|
| **File changes** | Path, line range, and concise before/after summary |
| **Action references** | Upstream repository, old SHA, new SHA, and verified tag comment |
| **Validation** | Checker or command and its observed result |
| **Security notes** | Permission, trigger, input, secret, runner, or credential risks |
| **Assumptions / Unknowns** | Facts not verified and the exact safe next step |

References: [Git references API](https://docs.github.com/en/rest/git/refs) · [Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use)
