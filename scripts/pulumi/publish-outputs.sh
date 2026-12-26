#!/usr/bin/env bash
# Description: Print the commands that give the stack's addresses to the GitHub Pages build.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../infrastructure"

for name in api_url auth_url user_pool_client_id images_url passkey_domain push_key; do
  variable="$(tr '[:lower:]' '[:upper:]' <<< "$name")"
  value="$(pulumi stack output "$name" --stack "${STACK:-dev}")"
  echo "gh variable set $variable --body \"$value\""
done
