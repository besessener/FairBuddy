#!/usr/bin/env bash
# Description: Install the browsers for the end-to-end tests: all, or the ones named.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npx playwright install --with-deps "$@"
