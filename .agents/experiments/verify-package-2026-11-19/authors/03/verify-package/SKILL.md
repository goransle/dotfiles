---
name: verify-package
description: Verify that an exact npm tarball installs in a fresh consumer and delivers a feature promised by a PR, with evidence for the PR description.
---

# Verify an npm package

Use one tarball, one fresh consumer, and one observable feature. Read the PR or user’s request and write down the public API or import to exercise and the result that will count as a pass.

1. **Identify the tarball.** Use the supplied artifact or fetch the requested exact registry version. If the task starts from a PR revision, use the repo’s release build and pack workflow at that revision. Record the package name and version, tarball SHA-256, and source commit or artifact location. Keep the tarball for replay.
2. **Install it in a fresh consumer.** Create a temporary project outside the checkout and any workspace. Install the tarball by absolute path with the required peer dependencies using normal dependency resolution. Reuse a suitable repo fixture or runner where it can operate against this external project. Confirm the lockfile records the local tarball and the exercised imports resolve from the installed package. Check any bundler or test configuration for aliases that could pull in checkout code or CSS.
3. **Run the feature.** Exercise the public consumer entry point and assert the promised result with the smallest suitable runtime check. For Grid React, import the documented package CSS, render the grouped-header JSX in a browser, and assert that the group header appears above its expected child headers. If the promise covers styling, assert a computed property supplied by the shipped CSS. Capture the actual assertion outcome.
4. **Report the result.** Give a paste-ready PR note with the tarball identity, install and test commands, relevant runtime and peer versions, and the observed result. Include the fixture and log locations or enough detail to repeat the check. Claim a pass only after the exact tarball installs and the runtime assertion passes. If a stage fails or cannot run, name the stage and show the first relevant error or missing prerequisite.
