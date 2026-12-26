#!/usr/bin/env bash
# Description: Look for known holes in the locked Python and Node dependencies with osv-scanner.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# With the whole database here, nobody learns what we use.
osv-scanner scan source --offline-vulnerabilities --download-offline-databases \
  --lockfile uv.lock --lockfile frontend/package-lock.json
