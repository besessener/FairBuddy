#!/usr/bin/env bash
# Description: Check the TypeScript types.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run typecheck
