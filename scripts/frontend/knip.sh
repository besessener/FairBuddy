#!/usr/bin/env bash
# Description: Find unused files, exports and dependencies.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run knip
