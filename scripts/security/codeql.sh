#!/usr/bin/env bash
# Description: Follow data through TypeScript, Python and the workflows with CodeQL, or through one of them; writes reports/codeql/*.sarif.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p reports/codeql

[ $# -gt 0 ] || set -- javascript-typescript python actions
status=0
for language in "$@"; do
  report="reports/codeql/$language.sarif"
  codeql database create "$work/$language" --language="$language" --build-mode=none --threads=0 \
    --codescanning-config=.github/codeql.yml --quiet
  codeql database analyze "$work/$language" --format=sarif-latest --output="$report" \
    --sarif-category="$language" --threads=0 --quiet
  jq --raw-output --exit-status '
    [.runs[].results[] | .locations[0].physicalLocation as $at
      | "\($at.artifactLocation.uri):\($at.region.startLine): \(.message.text) [\(.ruleId)]"]
    | .[], "'"$language"': \(length) findings" ' "$report"
  jq --exit-status '[.runs[].results[]] | length == 0' "$report" > /dev/null || status=1
done
exit "$status"
