#!/usr/bin/env bash
# Description: Run mutation testing with a minimum kill rate (default 80) for all of the API, or "domain" or "api", or a part of it such as "api 1/10".

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

root="$PWD"
min_kill_rate="${1:-80}"
copies="$(mktemp -d)"
trap 'jobs -p | xargs -r kill; wait; rm -rf "$copies"' EXIT

# A mutant changes files, so each worker gets a copy of everything the tests of the API read.
# The ports are those of `worker-urls` in the settings.
start_workers() {
  local port copy
  for port in 9871 9872 9873 9874; do
    copy="$copies/$port"
    mkdir "$copy"
    tar -c pyproject.toml services tests frontend/app/lib | tar -x -C "$copy"
    PYTHONPATH="$copy/services/api/src" \
      uv run --project "$root" --directory "$copy" cosmic-ray http-worker --port "$port" > /dev/null &
  done
  for port in 9871 9872 9873 9874; do
    curl --silent --noproxy '*' --retry 30 --retry-connrefused --retry-delay 1 --output /dev/null "http://localhost:$port"
  done
}

run() {
  local name="$1" config="$2" part="${3:-1/1}"
  [ "$part" = "1/1" ] || name="$name-${part/\//-of-}"
  local session="reports/mutation-$name.sqlite"
  local rate score report

  mkdir -p reports
  rm -f "$session" reports/mutation-badge-*-"$name".svg
  uv run cosmic-ray init "$config" "$session"
  uv run cr-filter-pragma "$session"
  uv run python scripts/test/mutants.py select "$session" "$part"
  uv run cosmic-ray baseline "$config"
  uv run cosmic-ray exec "$config" "$session"
  uv run python scripts/test/mutants.py check "$session"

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
  domain)
    start_workers
    run domain cosmic-ray.toml "${3:-}"
    ;;
  api)
    start_workers
    run api cosmic-ray-api.toml "${3:-}"
    ;;
  all)
    start_workers
    run domain cosmic-ray.toml
    run api cosmic-ray-api.toml
    ;;
  *)
    echo "Usage: $0 [minimum] [domain|api] [part/parts]" >&2
    exit 1
    ;;
esac
