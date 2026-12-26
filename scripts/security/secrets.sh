#!/usr/bin/env bash
# Description: Search the whole git history for secrets with gitleaks.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

gitleaks git --redact --no-banner .
