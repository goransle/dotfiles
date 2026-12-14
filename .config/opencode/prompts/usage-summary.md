# End-of-job usage summary

Use this reference for normal and security-sensitive implementation jobs. The
summary is a compact account of the current user-requested job, not a claim
about the whole root session.

## Before work

- At job start, retain a valid same-job baseline when trustworthy usage
  metadata is already exposed. Record its scope and semantics; otherwise mark
  the relevant metric unavailable. Do not create collection tooling or extra
  workers to obtain it.
- Coverage is this job's own discovery, implementation, reviews, and directly
  observed calls. Label nested, inherited, or otherwise unknown activity
  outside coverage.

## Observed control-plane counts

Count only unambiguous events in the existing control-plane context:

- **New child sessions:** count created child sessions by role. A failed
  creation with no session ID is not a created child.
- **Continuations:** count calls reusing a `sessionID` by role; they are not new
  workers.
- **Parallel batches:** count batches containing at least two concurrent,
  independent calls.
- **Verification-fix retries:** count observed cycles that fix a verification
  failure and recheck it. This excludes generic tool failures and provider
  retries.

Do not write per-event files, create a ledger service, or broaden the job to
fill gaps.

## Usage and attribution

- Use native usage only from permitted metadata already exposed or a supplied
  snapshot with trustworthy, known semantics. Keep raw input, output,
  reasoning, cache-read, cache-write, and cost labels distinct when supplied.
- Missing is **unavailable**; a recorded zero is a real recorded zero and is
  not automatically free. Do not infer uncached input, add output and
  reasoning blindly, or double-count a parent, child, or continuation.
- Attribute cumulative counters to this job only with valid same-job start and
  end baselines, known semantics, non-overlap, and exclusion of unrelated
  work. Otherwise label them session-cumulative, partial, or unavailable. Do
  not invent a baseline retroactively or split totals by role without verified
  coverage.
- Recorded cost is not verified billing. Report elapsed time only with a
  reliable job start and end clock; never sum overlapping parallel durations
  or use a session-updated timestamp as active time. Make no savings claim
  without measurement.

## Close

- Take the final snapshot after required review work observed for this job is
  complete, before the closing answer. Include those reviews and observed
  counts; exclude the closing answer and later activity.
- Add a few concise lines to the existing post-review closure: scope,
  observed counts, and each available usage field with its label and
  uncertainty. Mention session-cumulative or partial scope where applicable.
  Do not add a reporting stage, service start, root wait, broad workspace
  statistics, transcript dump, permission workaround, or extra delegation.
- For a trivial implementation or read-only question, add no usage-reporting
  workflow.

Illustrative format (not real data): `Usage (this job): 2 new children (coder,
reviewer); 1 continuation (coder); 1 parallel batch; 1 verification-fix
cycle. Input: unavailable. Output: 0 recorded. Cost: session-cumulative,
not attributable; elapsed: unavailable.`
