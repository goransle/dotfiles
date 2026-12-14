---
name: verify-package
description: Verify that an exact npm tarball installs in a clean consumer and delivers a feature promised by a PR or release. Produce a short, rerunnable validation note.
---

# Verify an npm package

Use one tarball, one consumer, and one observable outcome.

1. **Define the check.** Read the PR or request for the package name, intended artifact, public usage, and expected result. Pick the smallest assertion that would fail if the promise were broken. If there are several plausible features, use the primary one and name it in the result.
2. **Identify the tarball.** Use the supplied archive, fetch the exact published version with `npm pack <name>@<version>`, or build and pack the requested PR revision using the repository's release scripts. For a PR build, record the full commit and use a clean checkout. Read the name and version from the packed manifest and record the archive's SHA-256. Treat a supplied artifact as the input even if another build has the same version.
3. **Install as a consumer.** Create a fresh project outside the source checkout and its workspace. Reuse a minimal consumer fixture or test harness when it can run in isolation. Install the archive by absolute path and use compatible versions of required peers. Check that the lockfile records the tarball and that its integrity matches the archive. Confirm the actual consumer resolves the exercised imports from its installed package. Remove source aliases and workspace links from the scratch harness so they cannot substitute source for the distribution.
4. **Exercise the public API.** Add the smallest consumer code that demonstrates the feature. Run it in the environment consumers use and assert the result there. For Grid React with shipped CSS and grouped JSX headers, import the documented CSS subpath and mount a grid through the public JSX API. In a real browser, assert that the group header spans the expected child columns and check one computed style that depends on the imported stylesheet. Packaging, installation, and a successful build are intermediate checks.
5. **Report evidence.** Give a paste-ready PR note with the package name and version, commit or artifact origin, SHA-256, install and test commands, and the specific observed result. Include peer versions and fixture or snippet details needed to rerun it. Mark **Pass** only when the identified archive was installed and the assertion ran successfully. For **Fail**, give the first package-related error or failed assertion. For **Blocked**, give the missing prerequisite or environment error and the last completed check.
