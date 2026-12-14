---
name: highcharts-samples
description: Build selected Highcharts samples from the latest master or demo-manager sample workflow and upload only that subset
disable-model-invocation: true
---

# Highcharts Samples

Use this skill when you need to build Highcharts samples with `~/hs/highcharts-demo-manager` and deploy only a chosen subset instead of the full sample tree.

## Repo paths
- Demo manager repo: `~/hs/highcharts-demo-manager`
- Master checkout used by the repo's sample-build workflow: `~/hs/highcharts/master`
- Mixed latest/master sample source from `getSamples.mjs`: `~/hs/highcharts/samples`

## Non-interactive setup
```bash
export CI=true
export GIT_TERMINAL_PROMPT=0
export GIT_PAGER=cat

cd ~/hs/highcharts-demo-manager
npm ci --no-audit --no-fund
```

## Choose the sample source

### Option A: pure `master` build
This matches the repo's CircleCI `build_samples` flow, which clones `highcharts/highcharts` at `master` and builds from `master/samples`.

If `~/hs/highcharts/master` already exists, update it:
```bash
git -C ~/hs/highcharts/master fetch origin master --depth 1
git -C ~/hs/highcharts/master checkout master
git -C ~/hs/highcharts/master pull --ff-only origin master
```

Otherwise create it with the repo's built-in command:
```bash
node ./bin/cli.js clone-repo -output ~/hs/highcharts -version master
```

Use:
```bash
SOURCE_ROOT=~/hs/highcharts/master
```

Preflight check:
```bash
test -d "$SOURCE_ROOT/samples/highcharts/website/industry-finance-dashboards"
```

### Option B: the repo's mixed latest/master workflow
`getSamples.mjs` reads `samples.download.yml` and currently uses:
- `base: latest`
- `subProducts` on `master` for `graphics`, `data`, `dashboards`, `highcharts/website`, `unit-tests`, `grid-lite`, and `grid-pro`

Run:
```bash
node ./getSamples.mjs
```

This writes samples to `../highcharts/samples`, so use:
```bash
SOURCE_ROOT=~/hs/highcharts
```

Preflight check:
```bash
test -d "$SOURCE_ROOT/samples/highcharts/website/industry-finance-dashboards"
```

## Build only a specific list of samples
The `build` command accepts a single sample directory via `-input`, so repeat it for each wanted sample and send all output to the same temp folder.

To avoid rewriting a shared top-level TOC on every one-sample build, use builders that generate per-sample assets only:
`html-flat,html-embed,meta-json,demo-json,html-with-code,html-nonav`

```bash
cd ~/hs/highcharts-demo-manager

BUILD_ROOT="$PWD/tmp/skill-selected-samples-$(date +%Y%m%d-%H%M%S)"
# Set SOURCE_ROOT to one of:
#   ~/hs/highcharts/master   # Option A
#   ~/hs/highcharts          # Option B after node ./getSamples.mjs

SAMPLES=(
  /samples/highcharts/website/industry-finance-dashboards
  /samples/highcharts/website/industry-healthcare-dashboards
  /samples/highcharts/website/industry-software-dashboards
  /samples/highcharts/website/industry-finance-demos
  /samples/highcharts/website/industry-healthcare-demos
  /samples/highcharts/website/industry-software-demos
)

mkdir -p "$BUILD_ROOT"
test -d "$SOURCE_ROOT${SAMPLES[0]}"

for sample in "${SAMPLES[@]}"; do
  node ./bin/cli.js build \
    -input "$SOURCE_ROOT$sample" \
    -output "$BUILD_ROOT" \
    -builders html-flat,html-embed,meta-json,demo-json,html-with-code,html-nonav
done
```

Because the sample list already starts with `/samples/...`, concatenating it to `SOURCE_ROOT` produces the local directory to build.

## Upload only that built subset
`demo-deploy` uploads whatever is under `-input`. If `BUILD_ROOT` contains only the selected samples, deploying `BUILD_ROOT` uploads only those samples.

### Auth
- Preferred local auth: `-AWSProfile <profile>` (uses `~/.aws/credentials` through `AWS.SharedIniFileCredentials`)
- Or omit `-AWSProfile` and rely on standard AWS env vars already exported in the shell, for example:
  - `AWS_ACCESS_KEY_ID`
  - `AWS_SECRET_ACCESS_KEY`
  - `AWS_SESSION_TOKEN` (if needed)
  - `AWS_REGION`

### Dry run first
```bash
node ./bin/cli.js demo-deploy \
  -input "$BUILD_ROOT" \
  -bucket wp-assets.highcharts.com \
  -output demos \
  -make-redirects \
  -AWSProfile wp-assets \
  -dryrun
```

### Real upload
Replace the bucket/profile values below unless you intentionally want to target that exact AWS environment.

```bash
node ./bin/cli.js demo-deploy \
  -input "$BUILD_ROOT" \
  -bucket wp-assets.highcharts.com \
  -output demos \
  -make-redirects \
  -AWSProfile wp-assets
```

## Example workflow with the exact sample list
1. `cd ~/hs/highcharts-demo-manager && npm ci --no-audit --no-fund`
2. Choose one source:
   - Option A: refresh `~/hs/highcharts/master` or run `node ./bin/cli.js clone-repo -output ~/hs/highcharts -version master`, then set `SOURCE_ROOT=~/hs/highcharts/master`
   - Option B: run `node ./getSamples.mjs`, then set `SOURCE_ROOT=~/hs/highcharts`
3. Confirm the source with `test -d "$SOURCE_ROOT/samples/highcharts/website/industry-finance-dashboards"`
4. Build these samples only:
   - `/samples/highcharts/website/industry-finance-dashboards`
   - `/samples/highcharts/website/industry-healthcare-dashboards`
   - `/samples/highcharts/website/industry-software-dashboards`
   - `/samples/highcharts/website/industry-finance-demos`
   - `/samples/highcharts/website/industry-healthcare-demos`
   - `/samples/highcharts/website/industry-software-demos`
5. Run `demo-deploy` against the generated `BUILD_ROOT` with `-dryrun`
6. Re-run without `-dryrun` to upload the same subset

## Notes
- The exact repo commands documented here come from `bin/cli.js`, `README.md`, `.circleci/config.yml`, `getSamples.mjs`, and `samples.download.yml` in `~/hs/highcharts-demo-manager`.
- No changes are required inside `~/hs/highcharts-demo-manager` to use this workflow.
