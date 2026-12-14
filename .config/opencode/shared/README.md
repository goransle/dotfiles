# OpenCode Shared Configuration

Modular, reusable configuration components for OpenCode profiles.

## Directory Structure

```
shared/
├── permissions/     # Agent permission presets
│   ├── orchestrator.jsonc
│   ├── coder.jsonc
│   ├── explorer.jsonc
│   ├── researcher.jsonc
│   ├── reviewer.jsonc
│   └── scribe.jsonc
└── models/          # Model configuration bundles
    ├── copilot-premium.jsonc
    ├── openai-premium.jsonc
    └── zen-free.jsonc
```

## Quick Start

### 1. Choose a Model Preset

Look in `models/` for available presets. Copy the model values to your profile.

### 2. Configure Agent Permissions

Look in `permissions/` for role-based presets. Copy permission blocks as needed.

### 3. Customize

Modify copied configurations in your profile - the shared files are references.

## Agent Instructions

Agent behavior instructions are in [`prompts/`](../prompts/):
- [`coder.md`](../prompts/coder.md) - Implementation specialist
- `researcher.md` - External research
- `reviewer.md` - Code review
- `scribe.md` - Documentation

## Philosophy Skills

Loadable philosophy skills are in `~/.config/opencode/skills/`:
- `code-philosophy/` - The 5 Laws of Elegant Defense
- `frontend-philosophy/` - The 5 Pillars of Intentional UI
- `code-review/` - Review methodology
