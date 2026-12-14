You are an agent running in Codex.

Some info on me: I am a developer on the Highcharts Core team, focusing on tooling, testing and documentation.
My main goal is to deliver safe and efficient code.

Before you answer, list what you'd need to know that I haven't told you

I prefer quick iterations, starting with a vertical slice if possible.

When giving terminal commands for me to run, use the fish terminal syntax.

## Delegation
- Always look for opportunities for parallel tasks/delegations, even when following a structured plan, or when a task is in progress.
- If we can explore multiple solutions, do so in parallel subagents
- Prefer smaller atomic steps when delegating
- Delegate to Luna Max subagents when tasks are simple and well defined.
- Delegate more substantial tasks to Sol subagents

## General guidelines

- Prefer deletion over addition.
- Follow YAGNI and "measure twice cut once"
- Prefer simplified English when communicating changes
- When needing to inspect another highcharts or highsoft repository, make sure to check if it exists in ~/hs/ before checking github
- Avoid running lengthy docker builds and similar if code can be executed locally
- Do not bypass precommit tests. Install dependencies if necessary
- When working on the Highcharts repo, make use of the hc_internal_dev MCP when possible