---
name: verify-package
description: Verify that an exact npm package tarball installs and delivers one promised feature in an isolated consumer. Use for PR, candidate, or release package checks.
---

# Verify an npm package

1. **Define the check.** Identify the package, requested artifact or source revision, and one observable result that would demonstrate the PR's promise. Use the public import and API a consumer would use.
2. **Pin the tarball.** Use the supplied artifact verbatim. If given a source revision, confirm it and reuse the repository's release build and pack commands to assemble the distributable. If given a registry version, fetch that exact version as a tarball. Record the artifact's origin, manifest name and version, and digest. A tarball you build locally is evidence for that build.
3. **Install in isolation.** Create a fresh consumer outside the repository and any workspace. Reuse an existing consumer fixture if it can run there with local aliases and links removed. Install the tarball by absolute path with supported peer versions and normal dependency resolution. Check the lockfile's tarball entry and integrity where available, and confirm the imports used by the check resolve inside the consumer's installed package. A matching version string alone is insufficient. Surface install and peer failures without forcing them through.
4. **Run one assertion.** Use the smallest fixture that calls the public API and asserts the promised result at runtime. Reuse the repository's test tooling when it can run the isolated fixture. For Grid React, import the documented shipped CSS and render grouped columns through JSX. In a real browser, assert that the group header is visible over its expected children. If CSS delivery is part of the promise, confirm the CSS import resolves from the installed package and a relevant style takes effect. For a CLI or library feature, assert the corresponding output or runtime result.
5. **Report for the PR.** Give a verdict, artifact identifier and digest, consumer environment and relevant peer versions, the command or fixture needed to replay, and the assertion's observed result. Mark **passed** only when that tarball installs and the assertion succeeds. For a failure, name the failing stage and include the relevant error or actual result. If tooling or artifact access prevents the check, mark **blocked** and state what remains unverified.

Keep the fixture and generated files outside the working tree. Verification uses a local consumer and produces evidence for the tested behavior.
