#!/usr/bin/env bash
# Description: Run the frontend mutation tests (at least 80 % killed), all of them or a part such as 1/8.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

MUTATION_PART="${1:-1/1}" npm run test:mutation
