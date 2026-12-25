#!/usr/bin/env bash
# Description: Lint the frontend.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run lint
