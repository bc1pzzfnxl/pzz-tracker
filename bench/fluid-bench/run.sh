#!/bin/sh
# Fluid Bench slider proof entry point.
# Prerequisites: bun, Node (astro check / build), Chrome/Chromium.
# Measurement notes live in harness.ts.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$ROOT"
exec bun bench/fluid-bench/measure.ts
