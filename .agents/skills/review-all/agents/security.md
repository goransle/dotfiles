# Security boundaries

Use when in-scope code accepts untrusted input, checks identity or permissions, handles secrets, or reaches a sensitive sink such as a query, shell, file, network request, or HTML renderer.

- Identify the entry point, trust boundary, relevant guard, and sensitive operation. Trace the in-scope path from source to sink.
- Check whether an attacker can bypass authorization, cross tenant or resource boundaries, inject data, redirect or fetch an unsafe URL, or expose secrets. Include the attacker control and outcome.
- Verify the exact validation and encoding already present. Report a concrete reachable path, not a suspicious API name or generic checklist item.

For a security-only scan, use the dedicated security workflow instead of this role. Return candidates using [_shared.md](_shared.md).
