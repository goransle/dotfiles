# Dotfiles

Run with Git and Bun (tested with Bun 1.4.5). No package install is needed.

- `bun dotsync.ts push` mirrors the configured paths from home, commits their
  changes and pushes the current branch. Missing source paths are skipped.
- `bun dotsync.ts pull` runs `git pull` first, then overwrites matching files in
  home. Files found only in home are kept.
- `bun test` runs the sync tests against temporary homes and local Git remotes.

The path list lives in [files.ts](files.ts). Bunches and Hammerspoon sync
only on macOS. The `.agents/` snapshot includes skills, experiments and the
skill lockfile. Installed dependencies, caches and `private.*` files are skipped.

Codex syncs `AGENTS.md`, personal skills and the preferences listed in
[codex.ts](codex.ts). Credentials, project trust, MCP servers and system
skills stay local. When a preference changes, pull rewrites `config.toml`
with Bun's TOML serializer. Other settings are retained, but formatting and
comments can change.
