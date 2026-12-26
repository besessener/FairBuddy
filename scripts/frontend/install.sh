#!/usr/bin/env bash
# Description: Install the frontend dependencies from the lockfile.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

npm ci
