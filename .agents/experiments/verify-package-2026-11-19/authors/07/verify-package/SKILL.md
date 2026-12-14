---
name: verify-package
description: Verify that an exact npm tarball installs in a fresh consumer and delivers one feature promised by a pull request.
---

# Verify a package

1. **Pick one promise.** Read the PR and its public usage example. Turn the promise into an assertion that would fail if the feature were missing. Identify the requested package, artifact or source revision, and supported consumer environment.
2. **Identify the tarball.** Use the supplied `.tgz` as-is. For an exact registry version, fetch its tarball. For a source revision, confirm the checkout and use the repository's distribution build and pack commands against the publish directory. Record the source revision or registry version, the name and version from the packed manifest, and the archive digest.
3. **Install as a consumer.** Create a fresh project outside the repository and its workspace ancestry. Install the tarball by path with the necessary compatible peers and minimal runner dependencies. Use the consumer lockfile to confirm the direct dependency resolves to that file and compare its integrity with the tarball bytes. Confirm the tested imports resolve inside the consumer's installed package using the actual runner or bundler. Keep workspace links, source aliases, and repository fallback paths out of resolution.
4. **Run the assertion.** Reuse an existing consumer fixture or runner if it can operate against that installation. Exercise the published entry points with the smallest real usage. For a Grid React grouped-header check, import CSS from the published subpath and render a JSX group with named child columns in a browser. Assert the group header spans its expected child headers and check a computed style supplied by the shipped CSS. For a non-UI package, invoke the public API and assert the promised result. A successful build establishes compilation only.
5. **Report for the PR.** Give the tarball identity and digest, consumer runtime and relevant peer versions, and the commands or fixture path needed to repeat the install and assertion. Name the observed behavior and its outcome. Report **pass** only when identity, install, and assertion are confirmed. Report **fail** with the first install or behavior failure attributable to the candidate. Report **blocked** with the missing prerequisite or evidence when the check cannot reach a verdict.

Keep the work to one artifact, one consumer, and one promise. Verification uses local installs and temporary fixtures and stops at the evidence report.
