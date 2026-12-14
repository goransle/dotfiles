---
name: plan-protocol
description: Guidelines for creating and managing implementation plans with citations
---

# Plan Protocol

Load this skill when creating or updating an implementation plan. Do not create a saved plan for a trivial, low-risk, known-scope change delivering one cohesive behavior; directly associated tests may be included.

## Plan Contract

- Use YAML frontmatter with `status`, `phase`, and `updated`.
- State a one-sentence goal.
- Record research-based decisions with `ref:delegation-id` citations.
- List every touched file and the concrete action planned for it.
- Use numbered tasks and valid phase status markers.
- Mark exactly one task `← CURRENT`.
- Delegate at task level, never at whole-phase granularity.
- A task is the smallest independently verifiable increment that leaves the repository valid: one cohesive behavior plus verification. File count does not define its boundary; explicit multi-file actions may go to `coder` when risk is bounded, or to `coder_senior` only for the exception cases below.
- For current or pending executable tasks, and completed tasks explicitly reopened for execution, split a task when it has multiple independently testable outcomes or contains a meaningful intermediate green checkpoint; for those tasks, a phase-sized mini-plan is invalid when it requires the implementer to decompose it before editing. Completed tasks not reopened are exempt.

## Memory Workflow

1. Before creating or substantially revising a plan, search memory for relevant project decisions, constraints, and preferences.
2. Use relevant results in the goal, decisions, or notes.
3. After a durable decision is confirmed, store a concise entry with its rationale.
4. Never store speculative options, transient TODOs, or unconfirmed assumptions.

## Required Format

Use this markdown structure:

```markdown
---
status: STATUS
phase: PHASE_NUMBER
updated: YYYY-MM-DD
---

# Implementation Plan

## Goal
ONE_SENTENCE_DESCRIBING_OUTCOME

## Context & Decisions
| Decision | Rationale | Source |
|----------|-----------|--------|
| CHOICE | WHY | `ref:DELEGATION_ID` |

## Touched Files
- `path/to/file.ts`: WHAT WILL CHANGE IN THIS FILE
- `path/to/other-file.ts`: WHAT WILL CHANGE IN THIS FILE

## Phase 1: NAME [COMPLETE]
- [x] 1.1 Completed task → `ref:DELEGATION_ID`

## Phase 2: NAME [IN PROGRESS]
- [ ] **2.1 Update the named files to deliver BEHAVIOR; verify with CHECK** ← CURRENT

## Phase 3: NAME [PENDING]
- [ ] 3.1 Future cohesive task and verification

## Notes
- YYYY-MM-DD: Observation or decision `ref:DELEGATION_ID`
```

Valid overall statuses are `not-started`, `in-progress`, `complete`, and `blocked`. Valid phase markers are `[PENDING]`, `[IN PROGRESS]`, `[COMPLETE]`, and `[BLOCKED]`. Only one phase may be `[IN PROGRESS]`.

## Native Persistence

The orchestrator owns and directly accesses the active plan at `~/Documents/Obsidian Vault/opencode-plans/<project-id>/<root-session-id>/plan.md`.

1. Resolve the current project and root-session identifiers from trusted session context, then construct the normalized absolute plan path.
2. Validate the complete markdown against this protocol, then persist it directly with a native edit or write.
3. Read the saved plan back before delegation. Confirm its content is complete, valid, and contains exactly one `← CURRENT` marker.
4. When verified evidence changes scope, sequencing, decisions, touched files, or task status, update and revalidate the plan before the next delegation.

The orchestrator authors and persists plans and other control-plane records. Workers and scribes receive task-relevant plan context in delegation contracts; they do not access, own, or edit the plan.

For this in-flight migration only, the legacy workspace location was a one-time bootstrap exception until the revised configuration loaded. The orchestrator then moved the active plan to the canonical Obsidian location. Future plans use only the canonical location above.

## Task Writing And Routing

1. Start with a concrete verb such as `create`, `update`, `remove`, `wire`, `rename`, or `test`.
2. Name each target file or component and state its intended edit.
3. Include the verification that completes the behavior.
4. Keep `## Touched Files` synchronized with task scope.
5. Route approved simple/normal tasks with explicit files, actions, cohesive behavior, verification, and bounded risk to `coder`; use `coder_senior` for architecture/data-flow, security/high-risk, difficult debugging, ambiguous/incomplete scope, broad/generated changes, or explicit escalation.

## Citations

- Cite architectural decisions, completed research tasks, and implementation choices derived from research.
- Use only real native child/session IDs whose completion result the orchestrator has read and verified.
- Do not invent citations or use memory as a substitute for research citations.

## Before Persisting

- [ ] Frontmatter and valid statuses
- [ ] One-sentence goal
- [ ] Research-based decisions cited
- [ ] Explicit touched files and actions
- [ ] Cohesive tasks with verification and correct agent routing
- [ ] For every current/pending executable task and any completed task explicitly reopened, apply the decomposition test in line 20 before persisting or delegating. Completed tasks not reopened are exempt.
- [ ] No phase-sized delegated task
- [ ] Exactly one CURRENT task
- [ ] Hierarchical task numbering
- [ ] Active root-session plan path used
- [ ] Saved plan read back with exactly one current marker
