---
name: get-gh-pr
description: "Retrieve or inspect a GitHub pull request with gh: use the current branch by default, an explicit PR number, URL, or branch when given, and the comments or reviews path when discussion data is requested."
---

# Get a GitHub pull request

1. Check that `gh` is installed with `which gh`. If it is missing, stop and report that command's failure. Completion criterion: `which gh` returns an executable path.
2. Check authentication with `gh auth status 2>&1`. Continue only when it succeeds; otherwise report the exact command and error. Completion criterion: the authentication check exits successfully.
3. Retrieve the PR:
   - With no explicit reference, run `gh pr view` in the current repository. This selects the PR for the current branch.
   - With a PR number, URL, or branch, pass it as the positional argument to `gh pr view`. Add `--repo OWNER/REPO` when the target is not the current repository.
   Completion criterion: the command exits successfully and identifies the requested PR.
4. Handle discussion requests with the native flags and fields:
   - For pull request comments, add `--comments`.
   - For review data, request `--json reviews,latestReviews`; include `comments` in that field list when structured comment data is also needed.
   `--comments` displays pull request comments; it is not a review listing.
   Completion criterion: the requested comments or review data is present and labeled according to the output mode.
5. If `gh pr view` reports an inaccessible repository or no matching PR, report the exact command and error, then ask for repository access or a valid PR reference. Completion criterion: the failure is reported verbatim and no alternate target is guessed.
