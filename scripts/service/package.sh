#!/usr/bin/env bash
# Description: Build the packages of both Lambdas (arm64, Python 3.14) into build/lambda/api and build/lambda/notify.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# The first word names the folder, the others go to `uv export`.
package() {
  local out="build/lambda/$1" requirements="build/lambda/$1.txt"
  rm -rf "$out"
  mkdir -p "$out"

  uv export --package fairbuddy-api "${@:2}" --frozen --no-dev --no-editable --quiet -o "$requirements"
  # uv caches the build of fairbuddy-api and misses source changes, so it is always rebuilt.
  uv pip install \
    --no-installer-metadata \
    --no-compile-bytecode \
    --python-platform aarch64-manylinux2014 \
    --python 3.14 \
    --target "$out" \
    --quiet \
    --refresh-package fairbuddy-api \
    -r "$requirements"

  # Lambda cannot write bytecode, so without this every cold start compiles everything again.
  # Unchecked hashes: the package never changes, and the same sources give the same archive.
  uv run --no-sync python -m compileall -q --invalidation-mode unchecked-hash "$out"
}

package api
# With `cryptography`, which would only slow down the start of the API.
package notify --extra push
