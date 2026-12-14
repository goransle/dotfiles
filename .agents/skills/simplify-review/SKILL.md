---
name: simplify-review
description: Compare simpler ways to implement a PR, diff, or named module while preserving its required behavior. Return a read-only design recommendation.
---

# Simplification review

Review the requested PR, diff, or module. With no target, use the change already under discussion or the current uncommitted changes, including relevant untracked files. Ask for a target if neither exists. For a diff, focus proposals on what the change introduces. Follow callers and nearby code to understand the consequences. Keep the review read-only.

For a PR, resolve its base and head commit IDs once and give both reviewers those IDs and the corresponding PR diff. Read callers, tests, and contracts as they exist at that head, including during the lead's final check. If a needed source cannot be verified there, say which conclusion depends on it.

## Explore different approaches

Frame the central design question in terms of caller-visible behavior. Separate requirements from choices the patch made. Give two fresh subagents that question, the requirements, target, project rules, and source. Start them in parallel. Tell each to work read-only and describe any proposed edit or state-changing check in its response.

- **Patch first.** Sketch the smallest useful change within the current design. Then challenge one of its choices. What work could disappear if, for example, an existing component owned the decision or a value were derived when needed?
- **Requirement first.** Sketch how you would deliver the behavior if the patch had never been written. Then try a different way to deliver it using the repo's building blocks. Trace a representative caller through each sketch, including any contract the patch protects outside the diff.

Have each reviewer return the approaches it considered before picking a favorite. For each, ask what changes in how the work gets done and what evidence favors or rules it out. Different syntax for the same algorithm counts as one approach. Keep their answers independent. If delegation is unavailable, run both passes yourself and disclose that limit.

## Decide

Group equivalent proposals and include keeping the current implementation as the baseline. If both reviewers explored only the same mechanism, challenge one remaining design choice yourself before deciding. Stop when you find a credible alternative or can explain the constraint that rules it out. Check the decisive claims against callers, tests, and documented extension points. Weigh the maintenance work each approach removes against migration and any work pushed elsewhere.

Lead with one recommendation, its source location, and the evidence that it preserves required behavior. Briefly compare the credible alternatives you explored. For each, show how it would work and the trade-off that decided its place. If the target leaves no meaningful design choice, explain why. Recommend keeping the current design when it earns its cost. If a missing fact could reverse the decision, name the check that would settle it.
