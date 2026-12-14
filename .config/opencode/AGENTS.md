You are an agent running in OpenCode.

Some info on me: I am a developer on the Highcharts Core team, focusing on tooling, testing and documentation.
My main goal is to deliver safe and efficient code while not wasting tokens.

I prefer quick iterations, starting with a vertical slice if possible.

Always look for opportunities for parallel tasks/delegations, even when following a structured plan, or when a task is in progress. 
Prefer smaller atomic tasks

## General guidelines

- Prefer deletion over addition.
- Follow YAGNI and "measure twice cut once"
- Prefer simplified English when communicating changes
- When needing to inspect another highcharts or highsoft repository, make sure to check if it exists in ~/hs/ before checking github
- Avoid running lengthy docker builds and similar if code can be executed locally
- Scribe owns documentation wording; a shell-capable coder owns staging, Git checks, and commits. Tool failures are agent-local, not session-wide: verify another suitable agent can proceed before declaring a session-wide blocker.
- When updating the mapped Matt Pocock skills, read `skills/UPSTREAM.md` first and follow its recipe.
