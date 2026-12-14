# Model Presets

Pre-configured model bundles for different use cases.

## Available Presets

| File | Provider | Cost | Best For |
|------|----------|------|----------|
| `copilot-premium.jsonc` | GitHub Copilot | Included | Work with Copilot subscription |
| `openai-premium.jsonc` | OpenAI | Pay-per-use | Maximum quality |
| `zen-free.jsonc` | OpenCode Zen | Free | Experimentation |

## Model Assignments

Each preset defines models for different agent roles:

| Role | Agents | Recommended Tier |
|------|--------|-----------------|
| Orchestrators | plan, build | Heavy reasoning (Opus/GPT-5.3) |
| Implementation | coder | Precision coding (Opus/Codex) |
| Specialists | explore, researcher, scribe, reviewer | Fast & capable (Sonnet/GPT-5.4) |

## Usage

Copy the relevant model values into your profile's `opencode.jsonc`.
