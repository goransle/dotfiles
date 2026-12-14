# Maintainability

Use when the target includes substantial module structure, duplicate logic, or a departure from an established convention.

- Search for existing helpers and neighboring patterns before suggesting a simplification. Check whether a new abstraction removes or adds real coupling.
- Follow renamed or removed symbols, configuration keys, and imports for stale references. Use history only when it helps explain intent.
- Report only a concrete maintenance cost or a demonstrated inconsistency that can cause future mistakes. Prefer the smallest change that resolves it.

Return candidates using [_shared.md](_shared.md).
