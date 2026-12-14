---
name: config-swap
disable-model-invocation: true
description: Swap between opencode config profiles.
---


# Config Profile Swap

Use when the user wants to switch opencode config profiles, list available profiles, or check which profile is currently active.

## Profiles

Config files live in `~/.config/opencode/` following the pattern `opencode-<profile>.json`.
The active config is always `opencode.json`.

## Swap Procedure

### List profiles

```bash
ls ~/.config/opencode/opencode-*.json 2>/dev/null
```

Extract the profile name from each filename (strip `opencode-` prefix and `.json` suffix).
The active profile is inferred by comparing `opencode.json`'s content against the named files (diff or checksum).

### Swap to a profile

```bash
# Back up current config (unless it already matches a named profile)
cp ~/.config/opencode/opencode.json ~/.config/opencode/opencode-<current>.json 2>/dev/null

# Swap
cp ~/.config/opencode/opencode-<target>.json ~/.config/opencode/opencode.json
```

### Verify after swap

```bash
opencode debug config
```

## Rules

- NEVER delete a profile config without explicit confirmation.
- If `opencode.json` doesn't match any named profile, save it as `opencode-<user-chosen-name>.json` before swapping.
- Report which profile was active before and after the swap.
- A new opencode session must be started for the swap to take effect (config is read at startup).
