#!/usr/bin/env bash
# Description: Run the end-to-end tests against the site made by "build local"; options go to Playwright, e.g. --project=firefox.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run test:e2e -- "$@"
