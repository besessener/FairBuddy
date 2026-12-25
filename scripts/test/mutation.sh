#!/usr/bin/env bash
# Description: Run mutation testing with a minimum kill rate (default 80) for all of the API, or only "domain" or "api".

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

min_kill_rate="${1:-80}"

run() {
  local name="$1" config="$2"
  local session="reports/mutation-$name.sqlite"
  local rate score report

  mkdir -p reports
  rm -f "$session" reports/mutation-badge-*-"$name".svg
  uv run cosmic-ray init "$config" "$session"
  uv run cr-filter-pragma "$session"
  uv run cosmic-ray baseline "$config"
  uv run cosmic-ray exec "$config" "$session"

  report="$(uv run cr-report --surviving-only --no-show-output --no-show-diff "$session")"
  echo "$report"
  {
    echo "## Mutation Testing: $name"
    echo
    echo '```'
    echo "$report"
    echo '```'
    echo
    echo "Minimum required kill rate: **${min_kill_rate}%**"
  } > "reports/mutation-summary-$name.md"

  # The score comes first in the name, so that sorting the files finds the lowest one.
  rate="$(uv run cr-rate "$session")"
  score="$(printf '%05.1f' "$(uv run python -c "print(100 - $rate)")")"
  uv run cr-badge "$config" "reports/mutation-badge-$score-$name.svg" "$session"

  uv run cr-rate "$session" --fail-over "$((100 - min_kill_rate))"
}

case "${2:-all}" in
  domain) run domain cosmic-ray.toml ;;
  api) run api cosmic-ray-api.toml ;;
  all)
    run domain cosmic-ray.toml
    run api cosmic-ray-api.toml
    ;;
  *)
    echo "Usage: $0 [minimum] [domain|api]" >&2
    exit 1
    ;;
esac
