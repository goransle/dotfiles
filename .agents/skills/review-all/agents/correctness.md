# Correctness

Use for in-scope logic, state transitions, concurrency, and error handling.

- Trace inputs through the relevant branch to its output or side effect. Check boundary values, nullability, ordering, cancellation, and exceptional paths that the surrounding code permits.
- For switches and filters, inspect the actual type or event source to see which cases are possible. For async or concurrent work, check whether stale results or non-atomic updates can change the outcome.
- Follow relevant callers and invariants before claiming a path is reachable. Describe one concrete scenario that produces the wrong result.

Return candidates using [_shared.md](_shared.md).
