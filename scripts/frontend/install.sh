#!/usr/bin/env bash
# Description: Install the frontend dependencies from the lockfile.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../frontend"

# A script of any package could change all others, and with them the site.
npm ci --ignore-scripts
