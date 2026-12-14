---
name: ranked-vote
description: Run an independent ranked vote across subagents, or tally existing ballots.
---

# Ranked vote

For a new vote, freeze the decision question, criteria, idea IDs and descriptions before collecting ballots. If the user requests idea generation, complete that round first. Preserve the requested voter count and model. For a replay, use the original voter roster and rankings and go directly to the tally.

Keep the poll in one JSON file. Declare the expected voter IDs up front. Each ballot records one voter's ranking, best first. Example of a completed poll:

```json
{
  "ideas": {"A": "Weekly source availability", "B": "Weekly call volume"},
  "voters": ["v1", "v2"],
  "ballots": [
    {"voter": "v1", "ranking": ["B", "A"]},
    {"voter": "v2", "ranking": ["A", "B"]}
  ]
}
```

## Collect

Start with an empty ballots array. From the skill directory, run `python3 scripts/vote.py order poll.json` to get each voter's option order. The first option rotates across the roster. Give each voter the same question, criteria and full descriptions in its assigned order. Use fresh subagents with independent context, in batches sized to the available slots. Ask each for a complete strict ranking of IDs and a short rationale. Keep other voters' choices private until voting ends.

Capture each returned ranking under its voter ID. Ask the same voter to correct an invalid ballot. If a requested voter is unavailable, report the missing vote. For a historical replay, surface ambiguous or missing rankings rather than inferring them.

## Tally

Run `python3 scripts/vote.py tally poll.json`. For N ideas the first choice earns N points, the last earns 1. Equal totals share a competition rank (1, 2, 2, 4). The helper checks the declared roster and every ranking before printing points, first-place votes and top-two appearances. Use a different scoring method only when requested and describe it explicitly.

Report the decision question, vote count, scoring rule, ranked table and ties. Attribute rationales to the ballots that expressed them. If reporting repeatability matters, include the poll file or the ordered ballots so the user can rerun the tally.
