#!/usr/bin/env bash
# Description: Run the load test with k6 against the API in $API_URL.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

: "${API_URL:?Set API_URL, for example from ./buddy.sh pulumi outputs}"

k6 run infrastructure/tests/load/api.js
