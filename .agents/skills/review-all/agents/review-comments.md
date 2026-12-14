# Verify existing PR feedback

Honor the requested PR, reviewer, review, or individual thread. For a review or reviewer, collect the review body, inline comments, and replies, including resolved and outdated threads. Follow pagination. An overview can repeat an inline claim or contain a separate one. Group duplicates, link each distinct claim to its source, and report any inaccessible portion.

For each claim:

1. Identify the original reviewed commit from the comment or review and the current PR head (the final head for a merged PR). Thread state and the current diff position are navigation aids. Use commit-pinned source or blobs as evidence.
2. Check the triggering case at the reviewed commit, then at the head if it moved. For claims about a missing change, compare the review-time diff base with the reviewed commit. For generated images, compare the blobs to establish whether the asset changed and visually inspect the relevant version to verify its contents.
3. Assign one verdict:
   - **Valid** — the claimed issue exists at the reviewed commit and still affects the head.
   - **Already addressed** — demonstrate the original issue, identify a later change that removes it, and verify the behavior at the head. Link the fixing commit when available.
   - **Unsupported** — evidence at the reviewed commit contradicts the claim. A fix already present when reviewed belongs here.
   - **Needs verification** — identify the missing revision, artifact, or behavioral check that would settle the claim.

Report the actionable claims first. For each, give the verdict, trigger or disputed fact, decisive evidence, and a link to the thread. Include the reviewed and head revisions and any coverage limits. Recheck a moving head before reporting or pushing.

A request to check feedback ends with the verdicts. When asked to fix valid issues, apply them on the intended PR branch, run the relevant checks, and push the verified fixes. Report what was fixed and how it was verified. Reply to or resolve GitHub threads only when the user explicitly requests that action.
