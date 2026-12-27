#!/usr/bin/env bash
# Description: Build the static site into frontend/out; with "local" for the local API, as the browser tests need it.
#
# "local" keeps a PAGES_BASE_URL that is already set: with http://localhost:4173 there is no base path, as on a domain
# of its own.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

if [ "${1:-}" = "local" ]; then
  export PAGES_BASE_URL="${PAGES_BASE_URL:-http://localhost:4173/FairBuddy}"
  export NEXT_PUBLIC_API_URL="http://localhost:4174"
  export NEXT_PUBLIC_AUTH_URL="http://localhost:4174/auth"
  export NEXT_PUBLIC_IMAGES_URL="http://localhost:4174/images"
  export NEXT_PUBLIC_USER_POOL_CLIENT_ID="local"
  export SOURCE_MAPS="true"
  # As on the live site, where people stay signed in unless they say otherwise.
  export NEXT_PUBLIC_HOSTING="aws"
  export NEXT_PUBLIC_PASSKEY_DOMAIN="localhost"
  export NEXT_PUBLIC_LEGAL_URL="https://example.com/legal"
  # A public key that browsers accept, so no secret. Nobody has the private one.
  export NEXT_PUBLIC_PUSH_KEY="BNhSFO1XL39CrB_CkNjyW4gveqsLahM3wrRBQNA9b6n9v1BeaFXc0wZX6c_OR6wTmBwnNNy9mycnIDQNz5qixQo" # gitleaks:allow
fi

NEXT_PUBLIC_VERSION="${NEXT_PUBLIC_VERSION:-$(git describe --tags --always)}"
export NEXT_PUBLIC_VERSION

# Not through npm, which looks for programs in node_modules/.bin first: any package could bring a "node" of its own.
node node_modules/next/dist/bin/next build
node scripts/build-csp.mjs
node scripts/build-maps.mjs
node scripts/build-sw.mjs
node scripts/budget.mjs
