---
name: plan-critique
description: Critique a proposed engineering approach before implementation. Compare it with a smaller alternative and recommend whether to proceed, revise, or resolve a specific unknown.
---

# Plan critique

Review the plan the user named, pasted, or most recently proposed in the conversation. A paragraph is enough. If the approach itself is missing or the target is ambiguous, ask for it. Keep the review read-only and return the critique in chat.

Identify the outcome, the constraints the user actually set, and the design choices still open. Look up relevant facts in available code, docs, or prior decisions. For a greenfield proposal, reason from the brief and label assumptions that affect the decision.

## Test the approach from two sides

Start two fresh subagents in parallel. Give each the same plan, goal, constraints, and available evidence. Tell each reviewer to work read-only and describe any proposed edit or state-changing check in its response. Keep their proposals independent.

- **Follow the plan.** Walk a representative case through the proposed steps. Where could the plan be carried out exactly as written and still miss its goal? Trace the most consequential assumption through the affected callers or workflow. Ask what observable result would reveal the failure.
- **Start from the goal.** Sketch the smallest approach that delivers the required outcome using what already exists. Where useful, identify a first slice that delivers value or tests a costly assumption. Compare it with the plan and identify what the extra steps buy, including obligations that a smaller approach would leave to someone else.

Either reviewer may endorse the original plan. Ask each for the evidence or condition that decides its conclusion. If delegation is unavailable, apply both perspectives directly and disclose the limit.

## Make the call

Check the decisive claims yourself. Tie each material objection to a plan step, a concrete consequence, and its evidence. Distinguish a contradiction from an open question. An omitted implementation detail matters only when it changes feasibility, sequencing, or how success will be recognized.

Lead with **Proceed**, **Revise**, or **Resolve [specific unknown] first**. For a sound plan, say which choice earns its cost. For a revision, give the smallest amendment and the observable result that would show it works. If the decision hinges on missing evidence, name the cheapest check and say how its possible results change the recommendation.
