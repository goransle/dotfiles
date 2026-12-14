# Upstream skill record

This is the source record for the ten installed Matt Pocock skills. The reviewed
baseline is commit [`3cca18b`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015)
of [`mattpocock/skills`](https://github.com/mattpocock/skills). It is a reviewed
comparison baseline, not the known original install commit or proof of byte
identity with the installed copies.

## Managed inventory

Every row includes `SKILL.md` and `agents/openai.yaml`. The listed companions
are managed with their skill; no local-only companions were found. An empty
`references/` directory is not a managed file.

| Local directory | Upstream directory | Additional managed companions |
| --- | --- | --- |
| `skills/writing-for-agents/` | [`skills/productivity/writing-for-agents/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/writing-for-agents) | `SKILL-MECHANICS.md` |
| `skills/grill-me/` | [`skills/productivity/grill-me/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/grill-me) | — |
| `skills/grilling/` | [`skills/productivity/grilling/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/grilling) | — |
| `skills/teach/` | [`skills/productivity/teach/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/teach) | `MISSION-FORMAT.md`, `RESOURCES-FORMAT.md`, `LEARNING-RECORD-FORMAT.md`, `GLOSSARY-FORMAT.md` |
| `skills/wait-what/` | [`skills/productivity/wait-what/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/productivity/wait-what) | — |
| `skills/grill-with-docs/` | [`skills/engineering/grill-with-docs/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/grill-with-docs) | — |
| `skills/prototype/` | [`skills/engineering/prototype/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/prototype) | `UI.md`, `LOGIC.md` |
| `skills/research/` | [`skills/engineering/research/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/research) | — |
| `skills/wayfinder/` | [`skills/engineering/wayfinder/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/wayfinder) | — |
| `skills/domain-modeling/` | [`skills/engineering/domain-modeling/`](https://github.com/mattpocock/skills/tree/3cca18b368ae95cdbdebbff572ccafa662551015/skills/engineering/domain-modeling) | `ADR-FORMAT.md`, `CONTEXT-FORMAT.md` |

Wayfinder's local tracker integration remains authoritative: `prompts/tracker.md`
and `opencode.json` own its repository and tool boundaries, while the skill
hands work through the tracker. Keep those local adaptations when comparing or
accepting upstream changes.

## Update recipe

1. **Pin the target.** Choose a target commit in the upstream repository and
   record its full SHA. Treat this document's SHA as the reviewed baseline only;
   ancestry and byte identity remain unknown unless separately established.
2. **Scope the inspection.** For each table row, inspect only the mapped local
   and upstream directories, including additions and deletions within those
   directories. Review `SKILL.md`, `agents/openai.yaml`, and every listed
   companion. Do not add skills by default.
3. **Compare before editing.** Where possible, compare local content with the
   recorded baseline and target. Classify differences as upstream changes,
   local adaptations, or unknown ancestry. Produce a diff-only report before
   proposing mutations.
4. **Resolve deliberately.** Stop and escalate unresolved conflicts or scope
   growth. Preserve unrelated files and the Wayfinder tracker boundaries; an
   accepted mutation must name the local adaptation it preserves.
5. **Validate the candidate.** Check frontmatter, metadata, links, and all
   companions for every mapped skill. Confirm additions and deletions are
   intentional and that no new skill entered the scope.
6. **Accept changes.** Apply only reviewed, accepted mutations. Diff-only work
   is complete without changing skill files; never imply automatic merge or
   overwrite safety.
7. **Advance the record.** After all mapped skills have been reviewed and
   accepted changes validated, replace the recorded baseline with the target
   SHA and inventory. The update is complete when the table, mappings,
   companions, and validation results describe the accepted state.
