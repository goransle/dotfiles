# Performance and resources

Use when the target includes a hot path, large collection, repeated I/O, cache, subscription, timer, or resource lifetime.

- Identify the workload and frequency. For a diff, compare old and new cost or lifetime; for a snapshot, establish the current cost. Include algorithmic growth and repeated work.
- Check resource release on success, error, cancellation, and repeated use. Trace whether a cache or subscription can grow without bound.
- State a measurable or clearly derived impact. Keep micro-optimizations and speculative scale concerns out of the findings list.

Return candidates using [_shared.md](_shared.md).
