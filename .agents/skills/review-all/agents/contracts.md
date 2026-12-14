# Contracts and integration

Use when the target includes an exported API, persisted data, schema, route, message, configuration key, or migration.

- For a diff, compare the old and new contract. For a snapshot, compare the current implementation with documented behavior and actual producers or consumers. Include defaults, optional fields, error behavior, and serialization.
- Find actual producers and consumers. Check renames, removed fields, type narrowing, migration order, and compatibility with stored or older data.
- Distinguish an intentionally versioned break from an accidental one. Cite a concrete consumer or documented contract before calling a change breaking.

Return candidates using [_shared.md](_shared.md).
