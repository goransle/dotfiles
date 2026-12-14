---
description: Run code review on files or recent changes
---

Delegate this scope to the canonical `reviewer` agent.

**Scope:** $ARGUMENTS

Use staged changes when the scope is empty, `git diff HEAD~1` when it is `recent`, or the specified files or directory otherwise. Return the reviewer's complete result.
