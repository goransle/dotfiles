---
name: plan-review
description: Criteria for reviewing implementation plans against quality standards
disable-model-invocation: true
---

# Plan Review

Load this skill when reviewing implementation plans, not code. The orchestrator supplies the plan content and active-plan path after validating the full plan contract. Review citation quality, completeness, structure, and actionability.

The reviewer is read-only: report findings to the orchestrator and do not rewrite, persist, or execute the plan.

## Review Criteria

### Citation Quality

- Research-based decisions use real `ref:delegation-id` citations.
- Completed research tasks link to the supporting delegation output.
- Claims and rationale are supported by the cited source.

### Completeness

- The goal is specific and matches the user's request.
- Dependencies, failure modes, risk, and relevant edge cases are covered.
- Every touched file is listed with its intended edit; broad globs do not hide work.
- Verification and expected outcomes are sufficient to mark each implementation task complete.

### Actionability And Routing

- Each task owns one cohesive behavior plus verification and can start without another planning pass.
- Related multi-file edits may remain one task when they implement one cohesive behavior plus verification, every file and action is explicit, and risk is bounded; route to `coder` by default and to `coder_senior` only for the exception cases below.
- File count alone is neither a review defect nor a senior-routing trigger.
- `coder` receives approved simple or normal tasks with explicit allowed files and actions and bounded risk, including cohesive multi-file tasks.
- `coder_senior` receives architecture or data-flow changes, security-sensitive or otherwise high-risk work, difficult debugging, ambiguous or incomplete scope, broad or generated changes, or explicit escalation. Bounded low-risk refactors and straightforward debugging remain `coder` work.
- Unrelated concerns are split, dependencies are sequenced, and independent work may run in parallel.
- Reject a CURRENT task that contains multiple independently delegable behaviors or requires the implementer to decompose it before editing; split broad multi-behavior work before delegation.
- Scope growth has an explicit stop-and-escalate path.

## Memory Workflow

1. Search memory for relevant durable decisions and constraints.
2. Flag conflicts unless the plan explicitly supersedes the prior decision.
3. Treat citations and direct research as authoritative; memory is supporting context.
4. Store only a durable policy change confirmed by the review.

## Severity

| Severity | Criteria |
|----------|----------|
| Critical | Missing key citations, unclear goal, missing touched files, no verification, a CURRENT task requiring further decomposition, or `coder` assigned work with a senior-routing risk or explicit escalation signal |
| Major | Vague scope, incomplete risk or edge-case coverage, unrelated concerns bundled, hidden dependencies, or missing escalation |
| Minor | Incomplete rationale, notes, or non-blocking sequencing detail |
| Nitpick | Optional wording or style improvement |

## Output

```markdown
## Plan Review

### Overall Assessment
APPROVE | REQUEST_CHANGES | NEEDS_DISCUSSION

### Blockers
- [Severity, location, issue, required fix]

### Suggestions
- [Improvement that reduces risk or ambiguity]

### Checks
- [Verification the final plan must include]

### Quality Assessment
| Check | Status |
|-------|--------|
| Goal and scope are specific | PASS / FAIL |
| Citations support decisions | PASS / FAIL |
| Touched files and actions are explicit | PASS / FAIL |
| Each task is executable by one agent without decomposition | PASS / FAIL |
| Agent routing and escalation are correct | PASS / FAIL |
| Verification, dependencies, and risks are covered | PASS / FAIL |

### Positive Observations
- [At least one concrete strength]
```

Do not rewrite or execute the plan, review code quality, skip citation checks, reject a task only because it names multiple files, or approve hidden file scope or internally decomposable bundles.
