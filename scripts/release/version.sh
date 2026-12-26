#!/usr/bin/env bash
# Description: Print the next version, from the commits since the last tag; fails if there is nothing to release.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

uv run cz bump --get-next --yes
