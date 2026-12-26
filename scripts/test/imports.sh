#!/usr/bin/env bash
# Description: Check who imports whom in the API, and that every package it needs is declared.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

uv run lint-imports
(cd services/api && uv run deptry src)
(cd infrastructure && uv run deptry .)
