#!/usr/bin/env bash
# Description: Run all frontend checks in order, as CI does.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

scripts/frontend/typecheck.sh
scripts/frontend/lint.sh
scripts/frontend/knip.sh
scripts/frontend/unit.sh
scripts/frontend/mutation.sh
scripts/frontend/build.sh local
scripts/frontend/e2e.sh
scripts/frontend/lighthouse.sh
