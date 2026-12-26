#!/usr/bin/env bash
# Description: Print the notes of the next version.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

version="$(scripts/release/version.sh)"

since=()
if last="$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null)"; then
  since=(--start-rev "$last")
fi

uv run cz changelog --dry-run --unreleased-version "v$version" ${since[@]+"${since[@]}"}
