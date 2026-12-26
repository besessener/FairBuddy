#!/usr/bin/env bash
# Description: Run the browser tests in Chromium, as desktop and phone, and check how much of the site they reach. Options go to Playwright; with one there is no limit.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

[ $# -gt 0 ] && COVERAGE=part || COVERAGE=all
export COVERAGE
npm run test:e2e -- --project=chromium --project=mobile "$@"
