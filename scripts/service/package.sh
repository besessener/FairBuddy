#!/usr/bin/env bash
# Description: Build the Lambda deployment package (arm64, Python 3.14) into build/lambda/api.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

out="build/lambda/api"
rm -rf "$out"
mkdir -p "$out"

uv export --package fairbuddy-api --frozen --no-dev --no-editable --quiet -o build/lambda/requirements.txt
# uv caches the build of fairbuddy-api and misses source changes, so it is always rebuilt.
uv pip install \
  --no-installer-metadata \
  --no-compile-bytecode \
  --python-platform aarch64-manylinux2014 \
  --python 3.14 \
  --target "$out" \
  --quiet \
  --refresh-package fairbuddy-api \
  -r build/lambda/requirements.txt

# Lambda cannot write bytecode, so without this every cold start compiles everything again.
# Unchecked hashes: the package never changes, and the same sources give the same archive.
uv run --no-sync python -m compileall -q --invalidation-mode unchecked-hash "$out"
