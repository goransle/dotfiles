# Verify-package prototype vote

Ten independent GPT-6.2 Sol authors each wrote one skill. Eight new GPT-6.2 Sol judges ranked all ten candidates after the drafts were frozen. Each judge received the same candidate texts in a different order, with anonymous letter IDs. Judges reviewed the instructions on paper. The prototypes have not been run against an npm package.

Ranks earned 9 points for first through 0 for tenth. Equal scores were broken by counts at first place, then second and subsequent places. All 80 ranks and 360 points were accounted for. Each skill passed the bundled skill validator. The SHA-256 of every candidate matched its frozen copy when the ballots were tallied.

[Author brief](brief.md) · [Voting instructions](voting-instructions.md) · [Candidate hashes, authors and presentation orders](manifest.json)

| Place | Prototype | Points (max 72) | First-place votes |
| ---: | --- | ---: | ---: |
| 1 | [I](authors/09/verify-package/SKILL.md) | 67 | 5 |
| 2 | [H](authors/08/verify-package/SKILL.md) | 63 | 3 |
| 3 | [G](authors/05/verify-package/SKILL.md) | 50 | 0 |
| 4 | [C](authors/06/verify-package/SKILL.md) | 43 | 0 |
| 5 | [A](authors/07/verify-package/SKILL.md) | 40 | 0 |
| 6 | [D](authors/01/verify-package/SKILL.md) | 35 | 0 |
| 7 | [F](authors/04/verify-package/SKILL.md) | 31 | 0 |
| 8 | [B](authors/10/verify-package/SKILL.md) | 23 | 0 |
| 9 | [J](authors/02/verify-package/SKILL.md) | 8 | 0 |
| 10 | [E](authors/03/verify-package/SKILL.md) | 0 | 0 |

## Individual ballots

| Judge | First → last |
| --- | --- |
| [01](ballots/01.json) | H › G › I › A › C › F › B › D › J › E |
| [02](ballots/02.json) | H › I › G › A › D › F › C › B › J › E |
| [03](ballots/03.json) | I › H › F › G › A › D › C › B › J › E |
| [04](ballots/04.json) | H › G › I › C › A › B › F › D › J › E |
| [05](ballots/05.json) | I › G › A › H › D › C › F › B › J › E |
| [06](ballots/06.json) | I › C › D › H › A › B › G › F › J › E |
| [07](ballots/07.json) | I › H › C › F › G › D › A › B › J › E |
| [08](ballots/08.json) | I › H › C › D › G › B › A › F › J › E |

## Judges’ reasoning

**Judge 01 · H first**

H ties the lockfile path and integrity to the tarball bytes, checks the actual resolver for public code and CSS, and requires a browser assertion that the group spans its intended children. It also covers a shipped CLI and specifies how to pack an exact PR revision.

H asks for Node and package manager versions in the PR note but omits resolved peer versions, which can determine whether the example installs or behaves the same way when replayed.

G gives clearer Fail and Blocked criteria and retains the lockfile, but its example checks general header structure without requiring the group to span the intended children, and its source-build instructions are less explicit about packing the assembled publish directory.

**Judge 02 · H first**

H checks the tarball reference and integrity, verifies the actual resolver for public imports including CSS, and requires the grouped header to span the intended children in a browser before reporting a pass.

H requires lockfile evidence without an equivalent proof path, so an otherwise verifiable install can get stuck when the package manager does not record tarball integrity in its lockfile.

I accepts equivalent package-manager proof and requests expected and observed results. H ranked higher because it explicitly ties a pass to a successful install, verified resolution, and a successful assertion, and calls out inherited dependency overrides as a source of misleading results.

**Judge 03 · I first**

I requires proof that the consumer installed the exact archive, allows equivalent package-manager evidence, and checks the actual runner or bundler before asserting the promised behavior. Its PR note captures expected and observed results with the versions and commands needed to replay them.

I leaves equivalent package-manager proof undefined and could be clearer about distinguishing a peer or harness misconfiguration from an install failure under a supported setup.

H explicitly verifies CSS resolution and excludes inherited overrides, but requires a matching lockfile integrity field and omits relevant peer versions from its evidence checklist.

**Judge 04 · H first**

H binds the lockfile to the exact archive bytes, checks the installed CSS and JS through consumer resolution, excludes inherited workspace overrides, and tests the visible header span in a browser. Its installed CLI example makes the same approach concrete beyond UI packages.

H asks for Node and package manager versions in the PR note but does not explicitly capture resolved peer versions, which can affect installation and replay.

G retains the lockfile and distinguishes supported-setup failures from blockers explicitly. Its Grid check calls for header structure without requiring the group to span its children, and its stylesheet assertion applies even when styling is outside the promise.

**Judge 05 · I first**

I ties package-manager evidence to the tarball bytes and checks the actual resolver in an isolated install. Its browser example asserts that the JSX group spans the intended children and checks computed style when promised.

I leaves equivalent package-manager evidence undefined and could more explicitly require a supported setup before attributing an install failure to the package.

G handles provenance, lockfile replay, and failure attribution well. Its Grid example asks for the expected header structure but does not explicitly require the group to span the intended children, and its identity check assumes a suitable lockfile.

**Judge 06 · I first**

I ties the archive bytes to the consumer install with lockfile integrity or equivalent evidence, checks the actual runner or bundler, and requires a runtime assertion that would catch a missing grouped header or promised stylesheet behavior.

I does not explicitly require preserving the first normal install error before attempting a workaround or establishing that the setup is supported before attributing an install failure to the tarball.

C has similarly strong artifact and resolution checks, including real paths and publish staging, but its PR note omits runtime and peer versions that can determine whether the consumer result is reproducible.

**Judge 07 · I first**

I requires proof that the installed archive matches the requested bytes, checks resolution in the actual runner, and tests the promised result at runtime. Its Grid example checks the span over the named children and a computed style when styling is part of the promise.

I does not explicitly say to verify that a peer or tooling error reproduces in a supported setup before assigning Fail to the package.

H checks CSS resolution explicitly and uses a separate checkout for PR builds, but assumes lockfile integrity is available and omits peer versions from its PR evidence.

**Judge 08 · I first**

I requires package-manager evidence tying the installation to the archive, verifies resolution through the actual runner or bundler, and gates a pass on the runtime assertion. Its Grid example checks header span and, when promised, a computed style from the shipped CSS.

I asks for the exact source revision but does not explicitly require a clean checkout, so uncommitted changes could enter a locally built tarball attributed to that revision.

H adds a separate checkout and explicitly verifies CSS resolution, but it requires lockfile integrity without allowing equivalent package-manager evidence and leaves peer versions out of the PR note.
