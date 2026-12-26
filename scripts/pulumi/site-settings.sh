#!/usr/bin/env bash
# Description: Print what the build of the site needs to know about the stack $STACK, as variables. Nothing of it is secret.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

output() {
  pulumi stack output "$1" --cwd infrastructure --stack "${STACK:-dev}"
}

# One by one, because `echo` would hide that one of them is missing.
for pair in PAGES_BASE_URL=site_url NEXT_PUBLIC_API_URL=api_url NEXT_PUBLIC_AUTH_URL=auth_url \
  NEXT_PUBLIC_IMAGES_URL=images_url NEXT_PUBLIC_USER_POOL_CLIENT_ID=user_pool_client_id \
  NEXT_PUBLIC_PASSKEY_DOMAIN=passkey_domain NEXT_PUBLIC_PUSH_KEY=push_key; do
  value="$(output "${pair#*=}")"
  echo "${pair%%=*}=$value"
done
echo NEXT_PUBLIC_HOSTING=aws
