---
name: verify-package
description: Verify that an exact npm package tarball from a PR, build, or release installs in a clean consumer and delivers a specific feature through its public API or CLI.
---

# Verify an npm package

Use [Rex](../shared/rex.md) for lengthy builds and installs with safe live output. Run each in its own producer or clean consumer directory. Keep manifest, integrity, resolution and CLI output checks on the normal runner.

1. **Define the promise.** From the request or package docs, write one assertion a consumer could observe. Choose the supported runtime and peers for that use case.

2. **Identify the tarball.** Use the supplied archive or retrieve the requested CI artifact or exact registry version. If the target is a PR commit, use a clean checkout at that commit and the project's release packaging steps. Pack the assembled directory used for publishing. Record the origin, name and version from the packed manifest, and SHA-256 of the archive. A local build verifies only the bytes it produced.

3. **Prove what the consumer loaded.** In a fresh project outside the workspace, install the tarball by absolute path with the required peers. Reuse a fixture if it runs there without source aliases, workspace links, or inherited overrides. Confirm the actual runtime or bundler resolves the exercised imports, styles, or executable from that installation.

   Match the lockfile's archive reference and integrity to the tarball using the recorded hash algorithm. If integrity is unavailable, install from the explicit archive path with a fresh package-manager cache and verify the archive digest before and after. Check the installer's record of the input. For npm, `npm ls --long --json` can report a `resolved` file path relative to the consumer.

4. **Run the assertion.** Use the documented entry point in the environment where the promise matters. For a CLI, invoke the installed command and check its output and exit status. For Grid React grouped headers, import the shipped CSS, render the documented JSX in a browser, and assert that the group header spans the intended child columns. Check a computed style when styling is part of the promise.

## PR evidence

Give the verdict, artifact origin and digest, relevant runtime, package manager and peer versions, and the expected and observed result. Include the commands and minimal fixture needed to replay the check.

- **Pass** when the install, resolution, and feature assertion all succeed.
- **Fail** when the package fails a required step in a confirmed supported setup. Identify the first failing step and its error or observed result.
- **Blocked** when a missing artifact, unverified installation, or environment issue prevents a verdict. Say which step you reached and what evidence is missing.
