#!/usr/bin/env bash
# Description: Ask the published addresses whether everything answers as it should, or only "site" or "api"; changes nothing. $SITE_URL, $API_URL, $AUTH_URL, $USER_POOL_CLIENT_ID, $IMAGES_URL and $PUSH_KEY come before the outputs of $STACK.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
status=0

# The value of a variable, else the output of the stack with the same name.
setting() {
  local name="$1" output
  output="$(tr '[:upper:]' '[:lower:]' <<< "$name")"
  if [ -n "${!name:-}" ]; then
    echo "${!name}"
  elif ! pulumi stack output "$output" --cwd infrastructure --stack "${STACK:-dev}" 2> /dev/null; then
    echo "Error: set $name, the stack has no $output." >&2
    return 1
  fi
}

report() {
  if [ "$1" = ok ]; then
    echo "ok    $2"
  else
    echo "WRONG $2" >&2
    status=1
  fi
}

# Asks until the status is right: what was just deployed may need a minute. Body and headers stay for `has`.
answers() {
  local expected="$1" name="$2" got="" try
  shift 2
  for ((try = 1; try <= ${TRIES:-12}; try++)); do
    got="$(curl --silent --show-error --compressed --max-time 20 --output "$work/body" --dump-header "$work/headers" \
      --write-out '%{http_code}' "$@")" || true
    if [ "$got" = "$expected" ]; then
      report ok "$name: $got"
      return
    fi
    [ "$try" -eq "${TRIES:-12}" ] || sleep 5
  done
  report wrong "$name: ${got:-no answer} instead of $expected"
}

# has <body|headers> <text> <name>, for the last answer
has() {
  if grep --quiet --ignore-case --fixed-strings -- "$2" "$work/$1"; then report ok "$3"; else report wrong "$3"; fi
}
has_not() {
  if grep --quiet --ignore-case --fixed-strings -- "$2" "$work/$1"; then report wrong "$3"; else report ok "$3"; fi
}

# With another key the push services refuse every message, and nobody but us would ever notice.
check_push_key() {
  local round
  curl --silent --show-error --compressed --max-time 20 --output "$work/body" "$site/sw.js" || true
  # The service worker names the scripts of the pages, these name what they load later, and so on.
  for ((round = 1; round <= 4; round++)); do
    { grep --only-matching --extended-regexp 'static/chunks/[^"]+\.js' "$work/body" || true; } | sort --unique |
      sed "s|^|$site/_next/|" | xargs curl --silent --show-error --compressed --max-time 60 > "$work/scripts" || true
    mv "$work/scripts" "$work/body"
    if grep --quiet --fixed-strings -- "$push_key" "$work/body"; then break; fi
  done
  has body "$push_key" "the site was built with the push key of the stack"
}

check_site() {
  local page header
  for page in login/ groups/ group/ activity/ friends/ settings/ join/ allow/ privacy/ sw.js manifest.webmanifest; do
    answers 200 "site /$page" "$site/$page"
  done
  answers 404 "site, a page that does not exist" "$site/there-is-no-such-page/"

  answers 200 "site /" "$site/"
  has body "Content-Security-Policy" "the page has a content security policy"
  has_not body "localhost" "the page was not built for the local API"
  if [ -n "${api:-}" ]; then has body "$api" "the page was built for this API"; fi
  # GitHub Pages does not let us set these. CloudFront names itself in its answers, whatever the domain.
  if grep --quiet --ignore-case '^x-amz-cf-id:' "$work/headers"; then
    for header in "strict-transport-security: max-age=31536000" "x-frame-options: DENY" \
      "x-content-type-options: nosniff" "content-security-policy: frame-ancestors 'none'" "permissions-policy: camera=()"; do
      has headers "$header" "site sends $header"
    done
    has headers "must-revalidate" "browsers ask for the page again each time"
    [[ "$(< "$work/body")" =~ _next/static/chunks/[^\"]+\.js ]] || true
    answers 200 "site, a script with a hash in its name" "$site/${BASH_REMATCH[0]:-no-script-in-the-page}"
    has headers "immutable" "browsers keep such a file"
    has headers "content-encoding:" "it is compressed"
  fi
  # Last, because it replaces the answer that the lines above look at.
  if [ -n "${push_key:-}" ]; then check_push_key; fi
}

check_api() {
  local origin preflight call
  origin="$(cut -d / -f 1-3 <<< "$site")"
  answers 401 "API without a token" "$api/home"
  answers 401 "API with a wrong token" --header "Authorization: Bearer wrong" "$api/home"
  # This one goes through to the function and the table.
  answers 404 "API, an invitation that does not exist" "$api/public/invites/there-is-no-such-code"
  has body '"invite_invalid"' "the function answers"
  has headers "cache-control: no-store" "nobody keeps the answer"
  # With a limit it counts the accounts, which fails when the boundary of the roles is an old one.
  answers 200 "API, whether sign-up is open" "$api/public/access"
  has body '"limit"' "it says how many accounts there may be"

  preflight=(--request OPTIONS --header "Access-Control-Request-Method: PUT"
    --header "Access-Control-Request-Headers: authorization,content-type")
  answers 204 "API, preflight of the site" "${preflight[@]}" --header "Origin: $origin" "$api/me"
  has headers "access-control-allow-origin: $origin" "the site may use the API"
  answers 204 "API, preflight of a stranger" "${preflight[@]}" --header "Origin: https://example.com" "$api/me"
  has_not headers "access-control-allow-origin" "no other site may use the API"

  # A token that never was: the pool refuses it, and says something else when it does not know the client.
  call="AWSCognitoIdentityProviderService.GetTokensFromRefreshToken"
  answers 400 "sign-in with a wrong token" --header "X-Amz-Target: $call" \
    --header "Content-Type: application/x-amz-json-1.1" \
    --data "{\"ClientId\": \"$client\", \"RefreshToken\": \"wrong\"}" "$auth/"
  has body "NotAuthorizedException" "sign-in knows the site"

  answers 403 "pictures without a signature" "$images/"
}

case "${1:-all}" in
  all | site | api) ;;
  *)
    echo "Error: there is nothing called $1 to check." >&2
    exit 1
    ;;
esac

# A stack that hosts no site only knows whose requests it takes.
site="$(setting SITE_URL 2> /dev/null ||
  pulumi config get fairbuddy:siteUrl --cwd infrastructure --stack "${STACK:-dev}" 2> /dev/null ||
  echo https://nobuddy.org/FairBuddy)"
site="${site%/}"
if [ "${1:-all}" != site ]; then
  api="$(setting API_URL)"
  auth="$(setting AUTH_URL)"
  client="$(setting USER_POOL_CLIENT_ID)"
  images="$(setting IMAGES_URL)"
  # A stack from before there were push messages has none.
  push_key="$(setting PUSH_KEY 2> /dev/null || true)"
  check_api
fi
if [ "${1:-all}" != api ]; then check_site; fi
exit "$status"
