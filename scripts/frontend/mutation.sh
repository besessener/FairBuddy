#!/usr/bin/env bash
# Description: Run the frontend mutation tests (at least 80 % killed), all of them or a part such as 1/8.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

report="reports/mutation/mutation.json"
rm -f "$report"
status=0
MUTATION_PART="${1:-1/1}" npm run test:mutation || status=$?

{
  echo "### Frontend mutants, part ${1:-1/1}"
  echo
  if [ -f "$report" ]; then
    jq --raw-output '
      [.files | to_entries[] | .key as $file | .value.mutants[] | {file: $file} + .] as $all
      | [$all[] | select(.status == "Survived" or .status == "NoCoverage")] as $missed
      | [$all[] | select(.status == "Killed" or .status == "Timeout")] as $noticed
      | (($noticed | length) + ($missed | length)) as $tested
      | "The tests noticed \($noticed | length) of \($tested) changes, at least 80 % are needed. Not noticed:",
        "", "```",
        ($missed[] | "\(.file):\(.location.start.line) \(.mutatorName): \((.replacement // "")[:80] | gsub("\\s+"; " "))"),
        "```"' "$report"
  else
    echo "Stryker left no report."
  fi
} > reports/mutation-summary.md
exit "$status"
