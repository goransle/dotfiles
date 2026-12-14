# Parallel subagent orchestration in OpenCode V2

## Question

What evidence-backed changes would make this OpenCode V2 setup more likely to dispatch independent subagents in parallel, without weakening task boundaries or verification?

## Executive summary

The setup already supports parallel delegation, but its guidance is conditional: work must be independent and disjoint. OpenCode V2 exposes no documented hard parallelism or concurrency switch. The best first intervention is therefore a prompt-only experiment in `prompts/build-orchestrator.md`: require an independence scan before acting, dispatch two or more qualifying slices in the same turn, state dependency and non-overlap constraints, and use background work selectively. This should increase the likelihood of parallel dispatch, not guarantee it.

## Current local state

- Root guidance already asks agents to look for parallel delegation and prefer smaller atomic tasks ([`AGENTS.md:6-9`](../AGENTS.md#L6-L9)).
- The active `build` agent uses the orchestrator prompt and allows `subagent` calls ([`opencode.json:4-6`](../opencode.json#L4-L6), [`opencode.json:46-49`](../opencode.json#L46-L49)). The global subagent deny is overridden at that agent level ([`opencode.json:1199-1204`](../opencode.json#L1199-L1204), [`opencode.json:46-49`](../opencode.json#L46-L49)).
- The build prompt permits parallel work only for independent tasks, says to prefer parallel quick agents, and requires disjoint write scope or read-only work ([`prompts/build-orchestrator.md:45-52`](../prompts/build-orchestrator.md#L45-L52), [`prompts/build-orchestrator.md:66-73`](../prompts/build-orchestrator.md#L66-L73)).
- The delegation skill applies the same gate: no shared files, mutable state, output-input dependency, or competing design decision ([`skills/delegation-protocol/SKILL.md:32-34`](../skills/delegation-protocol/SKILL.md#L32-L34)). The plan skill defines a task as the smallest independently verifiable increment ([`skills/plan-protocol/SKILL.md:18-20`](../skills/plan-protocol/SKILL.md#L18-L20)).
- Parallel behavior is already explicit in selected skills: code review runs two axes in parallel ([`skills/code-review/SKILL.md:3`](../skills/code-review/SKILL.md#L3), [`skills/code-review/SKILL.md:58-72`](../skills/code-review/SKILL.md#L58-L72)); research and Wayfinder research work also direct parallel background work ([`skills/research/SKILL.md:3-12`](../skills/research/SKILL.md#L3-L12), [`skills/wayfinder/SKILL.md:103-116`](../skills/wayfinder/SKILL.md#L103-L116)).
- No active test directory exists. Profile configurations are inactive unless copied into `opencode.json`; they are not evidence of active runtime behavior.

## External evidence

- The V2 agents documentation says primary agents can invoke subagents in the foreground or background, child sessions receive fresh context, catalog descriptions are visible, and agent-specific models and subagent permissions are supported: <https://opencode.ai/v2/docs/agents/>.
- Background subagent commands leave the parent available: <https://opencode.ai/v2/docs/commands/>.
- Subagent permissions are configurable and ordered by last match: <https://opencode.ai/v2/docs/permissions/>.
- The V2 configuration documentation does not document a direct parallelism or concurrency knob: <https://opencode.ai/v2/docs/config/>.
- First-party task-tool guidance says to launch multiple agents concurrently when possible and use one message with multiple tool uses: <https://github.com/anomalyco/opencode/blob/70f74112e3f4a33ea1af8209c979a5060d7d2a36/packages/opencode/src/tool/task.txt>.
- The first-party task implementation reports background work as running and completes it asynchronously: <https://github.com/anomalyco/opencode/blob/70f74112e3f4a33ea1af8209c979a5060d7d2a36/packages/opencode/src/tool/task.ts>.
- Plugins can transform tools and agents, but the plugin documentation does not describe a hook that forces concurrent calls: <https://opencode.ai/v2/docs/build/plugins/>.

## Options and tradeoffs

Ranked from lowest to highest intervention:

1. **Prompt-only orchestration rule (recommended).** Add a short pre-action independence scan and require same-turn concurrent dispatch for two or more qualifying slices. Require each dispatch to name its non-overlapping files/state and dependencies; keep dependent work sequential and use background calls only when the parent can safely continue. This is reversible and fits the documented mechanism. It may improve consistency without proving that every eligible task was parallelized.
2. **Sharper agent descriptions and permissions.** Make parallel-capable roles and their allowed subagents more explicit, or adjust ordered permission rules. This can improve discoverability and access, but the setup already permits `subagent` for `build`; it adds configuration risk and does not itself establish task independence.
3. **Per-agent model or profile changes.** Testing a model better at planning may change dispatch behavior, but profiles are inactive until copied into the active config, and model changes confound the orchestration experiment.
4. **Plugin enforcement.** A plugin could transform tool or agent behavior, but no documented hook guarantees concurrent calls. This is the most invasive option and may obscure normal orchestration and failure handling.

Parallelism has a safety cost: concurrent writes can conflict, duplicate work, or race shared state. The independence gate, explicit ownership, and final synthesis should remain mandatory. Foreground work gives tighter completion control; background work preserves parent availability but requires deliberate result collection.

## Recommendation

Start with one prompt-only change in `prompts/build-orchestrator.md`. Add this behavioral contract:

1. Before delegation, scan the task for independently verifiable slices.
2. If at least two slices qualify, dispatch them concurrently in the same turn.
3. Record each slice's owner, write scope, shared-state assumptions, and dependencies; do not parallelize when any overlap or output-input dependency exists.
4. Prefer foreground calls when synthesis needs immediate results; use background calls when the parent has safe independent work and will collect completion states.

Do not change permissions, models, profiles, or plugins until measurement shows that eligible work is still being serialized or that discoverability/access is the actual constraint.

## Evaluation

Run a small baseline-versus-intervention comparison on comparable normal tasks. Keep task mix, model, permissions, and profiles fixed; change only the prompt rule.

For each task, record:

- number of independently qualifying slices;
- number dispatched concurrently in the same turn;
- parallel-dispatch rate: concurrent dispatches divided by qualifying opportunities;
- elapsed time to the first usable combined result and to final completion;
- duplicate work, write conflicts, dependency mistakes, and verification failures;
- background calls left unresolved at closure.

Use several tasks with two or more qualifying read-only or disjoint slices, plus tasks that should remain sequential. Compare medians and failure counts, not invented targets. The intervention is useful only if parallel-dispatch rate rises without increased conflicts, missed dependencies, or verification failures.

## Limitations

The cited sources establish available mechanisms and guidance, not a guaranteed scheduler policy or performance result. Prompting changes likelihood rather than guarantees behavior. This note does not independently dump runtime configuration, and the repository has no active test directory to provide a ready-made orchestration benchmark. External behavior and configuration should be rechecked if the V2 documentation or first-party implementation changes.
