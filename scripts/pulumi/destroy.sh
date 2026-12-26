#!/usr/bin/env bash
# Description: Destroy the stack.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../infrastructure"

stack="${STACK:-dev}"
# Before anything is gone, not in the middle.
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] && pulumi config get fairbuddy:cloudflareZone --stack "$stack" > /dev/null 2>&1; then
  echo "Error: the DNS entries go, too. Set CLOUDFLARE_API_TOKEN." >&2
  exit 1
fi

pulumi destroy --stack "$stack"
