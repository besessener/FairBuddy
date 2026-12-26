#!/usr/bin/env bash
# Description: Run the frontend unit tests.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run test:unit -- "$@"
