---
name: verify-package
description: Verify that a consumer can install an exact npm package tarball and use a specific feature promised by a PR or release. Use for focused checks of shipped entry points, assets, and behavior.
---

# Verify an npm package

Use one tarball, one fresh consumer, and one observable acceptance check. Take the package, artifact or source revision, and expected behavior from the request and PR. State the assertion before running it, in terms a consumer can observe.

1. **Get the artifact.** Use the supplied tarball or download the exact requested registry version. For a PR candidate, record the commit and use the repo's package build and pack commands at that revision in an isolated checkout. Pack the staged distribution if that is what the release process ships. Record the tarball's name, package name and version from its manifest, and SHA-512 integrity. Label locally built and registry artifacts by their actual origin.
2. **Install it.** Create a fresh project outside the source checkout and workspace. Install the tarball by absolute path and add the supported peer dependencies and tools needed for the check. Use ordinary install behavior so dependency failures are visible. Check that the consumer lockfile records the tarball's integrity and that its installed manifest has the expected name and version. Resolve the imports used by the fixture with the actual runner or bundler and confirm they load from the installed distribution. Check any reused fixture config for aliases, links, or inherited paths that bypass the install.
3. **Exercise the public API.** Reuse an existing consumer fixture or runner if it works in isolation. Otherwise create the smallest fixture that imports the documented entry point and exercises the promise in the intended runtime. Assert the outcome. For grouped Grid React headers, import CSS through the public package subpath and render the documented JSX in a browser. Assert the group header and its relationship to the expected child columns. If styling is part of the promise, assert a computed style supplied by the shipped CSS.

Report **Pass** when installation, artifact identity, and the behavior assertion all succeed. Report **Fail** for a demonstrated install or behavior failure with the exact artifact and a supported consumer setup. Report **Blocked** when the artifact, environment, or evidence prevents a verdict. Stop once the one check has a verdict.

Return a paste-ready PR bullet with the verdict, package and version, tarball provenance and integrity, exact commands or a reproducible fixture reference, and the observed assertion or first blocker. Include runtime or peer versions that affect reproduction.
