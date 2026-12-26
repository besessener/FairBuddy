#!/usr/bin/env bash
# Description: Package the Lambda and deploy the stack $STACK (default dev; created if missing).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

scripts/service/package.sh

cd infrastructure
stack="${STACK:-dev}"
pulumi stack select --create "$stack"

config=()
if [ -n "${SITE_URL:-}" ]; then
  config+=(--config "fairbuddy:siteUrl=$SITE_URL")
fi
if [ -n "${HOST_SITE:-}" ]; then
  config+=(--config "fairbuddy:hostSite=$HOST_SITE")
fi
if [ -n "${PASSKEY_DOMAIN:-}" ]; then
  config+=(--config "fairbuddy:passkeyDomain=$PASSKEY_DOMAIN")
fi
# After a deployment that failed, the state can say that something is done which AWS has refused, and nobody would do it
# again. So it first learns what is there. Not from Cloudflare: that needs its key, also when nothing changes there.
pulumi refresh --stack "$stack" --yes --skip-preview --exclude '**cloudflare**'
pulumi up --stack "$stack" ${config[@]+"${config[@]}"}
