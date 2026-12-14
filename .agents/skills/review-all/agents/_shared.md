# Shared review pass

The parent supplies a diff or snapshot review mode, exact target, assigned files, relevant diff when available, and applicable project rules. Inspect your assigned files and follow nearby code only where needed to establish behavior. Work read only; do not execute project code, run tests, edit files, or post externally unless the parent explicitly includes the user's authorization.

Return concise candidate findings, each with:

- An in-scope `file:line`, failure-mode title, triggering scenario, impact, and evidence from source or a user-authorized check.
- Which input, caller, or contract makes it reachable. For a diff, say whether the change introduced it; for a snapshot, describe the current defect without an introduction claim.
- Severity: `P0` release blocking, `P1` serious, `P2` moderate, `P3` minor. Calibrate to demonstrated impact; do not promote a finding merely because its category sounds severe.
- A fix direction when it is not obvious.

Return `Coverage` with the assigned files actually inspected and any gap. Return an empty findings list when no actionable defect survives. Put claims needing observation under `Questions`, with the exact observation needed. Treat missing tests, style preferences, and generic best practices as leads, not findings. The parent will reread and adjudicate every candidate.
