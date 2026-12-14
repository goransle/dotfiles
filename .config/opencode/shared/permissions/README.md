# Permission Presets

Reusable permission configurations for OpenCode agents.

## Available Presets

| File | Agent Type | Access Level |
|------|------------|--------------|
| `orchestrator.jsonc` | plan, build | Coordination and control-plane writing |
| `coder.jsonc` | coder | Full implementation access |
| `explorer.jsonc` | explore | Read-only codebase navigation |
| `researcher.jsonc` | researcher | External research tools only |
| `reviewer.jsonc` | reviewer | Write-capable scoped remediation; audit-only when explicitly instructed |
| `scribe.jsonc` | scribe | Documentation writing only |

## Usage

These presets are reference copies, not runtime includes. Copy the relevant
`permissions` array into an agent definition and customize it for that profile.

```jsonc
{
  "agents": {
    "coder": {
      "model": "your-provider/your-model",
      "permissions": [
        // Copy rules from shared/permissions/coder.jsonc
      ]
    }
  }
}
```
