#!/usr/bin/env bash
# Description: Run the frontend mutation tests (at least 80 % killed).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run test:mutation
