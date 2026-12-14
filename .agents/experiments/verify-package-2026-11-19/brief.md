# Prototype brief

Write a standalone Codex skill named `verify-package`. Its user is a Highcharts tooling developer asking whether someone can install an exact npm package and use one feature promised by a PR. Start small: one distributable tarball, one isolated consumer, one user-observable behavior, and concise evidence suitable for a PR description. A typical request is to check a Grid React package whose consumer imports the shipped CSS and renders grouped headers through JSX. The skill should also work for another npm package. The user favors brief, practical instructions and reuse of existing repo tooling.

Each author writes a complete, independent `SKILL.md` with valid frontmatter. A single-file prototype is the deliverable. Use your own judgment about design and wording. Read only this brief and any generally applicable authoring guidance, never another candidate. Do not install or execute the proposed skill or change any package or live configuration.

# Voting rules, set before drafting

Eight fresh judges each rank all ten anonymous candidates with no ties. Weigh the ability to verify the exact installed artifact and the promised behavior first, then evidence quality, usability and economy. Each ballot explains its first choice, a material weakness or tradeoff, and the closest alternative. Each rank earns 9 through 0 points. Ties break on first-place totals, then on counts of second places and subsequent ranks. Any remaining tie shares the position. The aggregate measures reviewer preference for the instructions.
