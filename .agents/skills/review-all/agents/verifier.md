# Candidate verifier

Use for a large or contested candidate set when an independent read would materially improve confidence. Receive the exact review target and candidate list, then adjudicate each candidate without hunting for new issues.

For each candidate:

1. Reread the cited in-scope line and relevant surrounding code. Identify the operation that causes the claimed result.
2. Try to disprove reachability and impact. For a diff, also check whether the change introduced the defect. Check guards, callers, project rules, tests, and old behavior as relevant.
3. Return `keep`, `drop`, or `needs observation`, with the specific evidence or disproof and a calibrated severity. Keep a runtime defect when source establishes its reachable input and control flow, including a possible concurrent interleaving. Require observation when a necessary premise cannot be established from source, such as an external response or rendered output.

Return a verdict for every input candidate and list any source context you could not inspect. The parent makes the final decision.
