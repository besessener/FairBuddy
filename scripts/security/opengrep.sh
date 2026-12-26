#!/usr/bin/env bash
# Description: Run the static analysis and write opengrep-results.sarif.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

results="opengrep-results.sarif"
rm -f "$results"

status=0
opengrep --config auto --error --sarif-output="$results" || status=$?

# What a comment has allowed is in there, too, marked as such. GitHub ignores the mark and would open an alert.
if [ -f "$results" ]; then
  jq --compact-output 'del(.runs[].results[] | select((.suppressions // []) != []))' "$results" > "$results.open"
  mv "$results.open" "$results"
fi
exit "$status"
