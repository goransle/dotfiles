---
name: verify-package
description: Verify that the exact npm tarball from a PR, build, or release installs in a clean consumer and delivers a specific promised feature.
---

# Verify Package

Start with one tarball, one consumer, and one observable acceptance check.

1. **Define the check.** Read the PR or request and write one sentence describing what an end user should see or what the public API should return. Use the documented consumer entry points and supported runtime or peer versions.
2. **Identify the tarball.** Use the supplied archive, download the requested CI or registry artifact, or build and pack the exact requested revision using the repo's release packaging commands. Save the archive in a scratch directory. Record its package name and version from the packed manifest, its source (commit, CI artifact, or registry version), and SHA-256. If the requested artifact is unavailable, report the blocker. A locally packed build is evidence for that build alone.
3. **Install as a consumer.** Create a fresh project outside the repo and its workspace tree. Reuse a small fixture or harness if it can run there with normal consumer resolution. Install the archive by path along with ordinary supported peers. Check that the lockfile records that archive and that its integrity matches, or get equivalent proof from the package manager. Confirm the runner or bundler resolves the exercised package entries from the consumer's installed dependency. Remove workspace links, source aliases, and inherited build output from the fixture. Keep source and release configuration read-only during verification.
4. **Exercise the feature.** Run the smallest check that can fail if the promised behavior is absent. Use a browser assertion for rendered UI and a runtime assertion for CLI or library output. For Grid React grouped headers, import the public React entry and shipped stylesheet in the consumer, render a small JSX fixture, and assert that the named group header spans its intended child columns. If styling is part of the claim, also assert an expected computed style applied by the package stylesheet. Archive contents, successful installation, and a successful build show progress. Pass only after the behavior assertion runs against the installed package.

## PR evidence

Report the outcome as **Pass**, **Fail**, or **Blocked**, with the artifact origin and SHA-256, install and run commands, relevant runtime and peer versions, and the assertion's expected and observed result. For a failure, include the first actionable error and the stage it occurred in. Use **Blocked** when missing inputs or infrastructure prevent a verdict. Include the minimal fixture or its path when needed to reproduce the result.
