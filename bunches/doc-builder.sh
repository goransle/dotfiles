#!/bin/bash
set -euo pipefail

tmpdir="$(mktemp -d)"
cleanup() {
  rm -rf "$tmpdir"
}
trap cleanup EXIT INT TERM

npx --yes degit highcharts/highcharts "$tmpdir/highcharts"

cd ~/hs/doc-builder
rm -rf docusaurus/docs
rm -rf docusaurus/build
npm run doc-build -- "$tmpdir/highcharts/docs"
npm run build-prod
npm run deploy-prod
