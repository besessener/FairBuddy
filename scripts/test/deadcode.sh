#!/usr/bin/env bash
# Description: Find unused Python code.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

uv run vulture
# Once more without the tests, to find what only they still use.
uv run vulture --exclude "*/.venv/*,*/tests/*"
