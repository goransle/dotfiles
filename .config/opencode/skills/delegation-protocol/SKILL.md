---
name: delegation-protocol
description: Rules for cohesive task boundaries, agent routing, escalation, and parallel delegation
---

# Delegation Protocol

Load this skill only when implementation routing or task boundaries are ambiguous.

## Task Contract

An implementation task is one cohesive behavior plus verification. Explicit file scope is required; file count does not define the boundary. An approved cohesive multi-file task may go to `coder` when every file/action is explicit and risk is bounded; `coder_senior` is reserved for the cases below.

A phase-sized or internally decomposable bundle is invalid: it contains multiple independently delegable behaviors or makes the implementer decompose it before editing.

Before delegating, define:

- The behavior or outcome.
- Every file the agent may touch and the intended edit in each.
- The lightest relevant check and expected result.
- Dependencies and the escalation condition.

Split independently delegable behaviors. Do not split a cohesive behavior into per-file handoffs that obscure ownership or verification.

## Agent Routing

- Use `coder` for an approved simple or normal task with one cohesive behavior, explicit files/actions/checks, and bounded risk, including cohesive multi-file work.
- Use `coder_senior` for architecture/data-flow, security/high-risk work, difficult debugging, ambiguous or incomplete scope, broad/generated changes, or explicit escalation. Bounded low-risk refactors and straightforward debugging remain `coder` work.
- File count alone is never a senior-routing trigger. A broad task containing multiple independently delegable behaviors must be split before delegation; do not send it to either coder until each resulting task is cohesive.
- If a `coder` task expands, becomes unclear, or needs another file, stop before editing outside its declared scope and explicitly re-route to `coder_senior`.

## Parallel Delegation

Delegate tasks concurrently only when they have no shared files, shared mutable state, output-input dependency, or competing design decision. Otherwise sequence them.

## Memory Workflow

1. Search memory for durable project constraints or prior escalation patterns relevant to ambiguous routing.
2. Use confirmed constraints to set task boundaries and choose the agent.
3. Store only a newly confirmed, durable routing constraint; never store transient delegation outcomes.

## Checklist

- [ ] One cohesive behavior and its verification
- [ ] Explicit allowed files and intended edits
- [ ] Expected output and verification stated
- [ ] Dependencies checked
- [ ] `coder` for an approved simple or normal bounded task with explicit files and actions, including cohesive multi-file work, bounded low-risk refactors, and straightforward debugging; `coder_senior` only for architecture or data-flow changes, security-sensitive or otherwise high-risk work, difficult debugging, ambiguous or incomplete scope, broad or generated changes, or explicit escalation
- [ ] File count alone does not trigger `coder_senior`; broad multi-behavior tasks are split before delegation
- [ ] Escalation occurs before scope expands
- [ ] Parallel work is genuinely independent
