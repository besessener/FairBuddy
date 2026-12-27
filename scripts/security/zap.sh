#!/usr/bin/env bash
# Description: Scan the site made by "build local" and attack the local API with OWASP ZAP: both, or "site" or "api". Needs Docker, or $ZAP with the path of a zap.sh.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

image="zaproxy/zap-stable:2.17.1@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c"
work="$(mktemp -d)"
trap 'jobs -p | xargs -r kill; wait; rm -rf "$work"' EXIT

reports="reports/zap"
mkdir -p "$reports"
# In the container ZAP is another user.
chmod a+w "$reports"

# "-silent" keeps ZAP from calling home and from updating itself.
zap() {
  local plan=".zap/$1.yaml"
  if [ -n "${ZAP:-}" ]; then
    "$ZAP" -dir "$work/zap-$1" -cmd -silent -autorun "$PWD/$plan"
  else
    docker run --rm --network host --volume "$PWD:/zap/wrk:rw" "$image" \
      zap.sh -cmd -silent -autorun "/zap/wrk/$plan"
  fi
}

# Like the other downloads in CI: once without an answer from the registry is no reason to give up.
pull() {
  local try
  for try in 1 2 3 4 5; do
    docker pull --quiet "$image" > /dev/null && return
    sleep $((try * 5))
  done
  echo "Error: cannot download $image." >&2
  return 1
}

# Both start empty, so neither may be running already.
start() {
  local url="$1"
  shift
  if curl --silent --noproxy '*' --output /dev/null "$url"; then
    echo "Error: something already answers at $url. Stop it first." >&2
    exit 1
  fi
  "$@" > /dev/null &
  curl --silent --noproxy '*' --retry 30 --retry-connrefused --retry-delay 1 --output /dev/null "$url"
}

scan() {
  case "$1" in
    site)
      start "http://localhost:4173/FairBuddy/" node frontend/scripts/serve.mjs
      (cd frontend/out && find . -type f) |
        sed -e 's|^\.|http://localhost:4173/FairBuddy|' -e 's|/index\.html$|/|' > "$reports/site.txt"
      ;;
    api)
      start "http://localhost:4174/" scripts/service/start.sh
      uv run python scripts/security/story.py "$reports/story.har" || exit 1
      ;;
    *)
      echo "Error: there is nothing called $1 to scan." >&2
      exit 1
      ;;
  esac
  zap "$1"
}

[ $# -gt 0 ] || set -- site api
[ -n "${ZAP:-}" ] || pull
# The other one is scanned, too, after one with findings.
status=0
for name in "$@"; do
  scan "$name" || status=1
done
exit "$status"
