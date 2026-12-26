#!/usr/bin/env bash
# Description: Run the static analysis and write opengrep-results.sarif.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

opengrep --config auto --error --sarif-output=opengrep-results.sarif
