---
name: agent-browser
description: Use agent-browser CLI for browser automation, UI validation, screenshots, console checks, and reproducible QA flows.
---

# agent-browser

Use `agent-browser` for browser automation whenever it can cover the task. It is preferred over Playwright MCP/browser_* tools for ad-hoc QA and browser interaction.

Before a non-trivial browser task, load the installed version's current instructions:

```bash
agent-browser skills get core
```

Core workflow:

```bash
agent-browser open <url>
agent-browser snapshot -i
agent-browser click @e1
agent-browser fill @e2 "text"
agent-browser wait --text "Expected text"
agent-browser console --json
agent-browser errors --json
agent-browser screenshot evidence.png
```

Re-run `agent-browser snapshot -i` after navigation or DOM changes before using new refs. Use Playwright MCP/browser_* only if `agent-browser` is unavailable or clearly cannot perform the required action.
