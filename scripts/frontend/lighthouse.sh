#!/usr/bin/env bash
# Description: Run Lighthouse against the site made by "build local".

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm run lighthouse
