#!/usr/bin/env bash
# Description: Start the local API on port 4174, with fake sign-in and image store. Needs no AWS.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

exec uv run python -m services.api.local.server
