---
name: copilot-review
description: Run an independent code review through GitHub Copilot CLI when the user asks for a second model, a Gemini or Claude review, or a Copilot CLI review.
---

# Copilot review

Choose a reviewer from a different model family than the active agent. For Codex, default to Gemini 4 Hydrogen (`gemini-4-hydrogen`) with high reasoning effort, with Claude Opus (`claude-opus-5.5`) as the alternative. For Gemini, prefer Opus. For Claude, prefer Gemini. Honor a named reviewer or a request for both. If the primary family is unknown and matters to the choice, ask. If a requested model conflicts with the independence requirement, surface the conflict.

Use the exact model ID. Copilot's `/model` picker shows the account's current choices. If a default is unavailable, try the other eligible default and disclose the substitution. If the user specifically requested a model, report its failure and let the user choose a substitute.

Prepare the evidence locally. Capture the requested PR, revision range, staged changes, worktree, or file snapshot, including paths, relevant context, and any review focus. For a worktree review, account for staged, unstaged, and untracked files. Include only in-scope material suitable for sending to GitHub Copilot. For large changes, split by related files and track coverage.

Give each reviewer a named background tab per batch using [private reviews in Rex](../shared/rex.md). If Rex or the shared launcher is unavailable, run the helper directly and pass `--progress` in a captured interactive terminal.

For a staged-only review, run the bundled helper from the target Git repository. This direct example captures the complete staged diff before contacting Copilot.

```sh
python3 "$HOME/.agents/skills/copilot-review/scripts/review.py" --staged
```

For other scopes, finish capturing the evidence and check that capture succeeded, then supply the saved material on stdin. If the skill is installed elsewhere, resolve `scripts/review.py` relative to this file.

The helper starts a fresh CLI session in a temporary directory, supplies the evidence directly, and checks the main agent's model usage before releasing its response. Copilot has ten minutes by default. Override this with `--timeout SECONDS`. For two requested reviewers, give each the same captured evidence independently.

While Copilot runs, finish any independent verification. Then wait on the existing command session for 60 seconds at a time until it exits. Send a progress update when you have a finding, a failure, or a decision for the user.

Verify each candidate against the exact source. Report confirmed findings by impact, with file and line, trigger, and consequence. Name the verified reviewer and reviewed scope. Disclose missing context, failed passes, or skipped files. Keep the review read-only unless the user also asked for fixes.
