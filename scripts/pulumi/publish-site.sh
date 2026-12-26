#!/usr/bin/env bash
# Description: Build the site for the stack $STACK and publish it on its CloudFront address (needs fairbuddy:hostSite).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

output() {
  pulumi stack output "$1" --cwd infrastructure --stack "${STACK:-dev}"
}

if ! site_url="$(output site_url 2>/dev/null)"; then
  echo "Error: the stack hosts no site. Set fairbuddy:hostSite to true and deploy first." >&2
  exit 1
fi
bucket="s3://$(output site_bucket)"
distribution="$(output site_distribution_id)"

PAGES_BASE_URL="$site_url"
NEXT_PUBLIC_API_URL="$(output api_url)"
NEXT_PUBLIC_AUTH_URL="$(output auth_url)"
NEXT_PUBLIC_IMAGES_URL="$(output images_url)"
NEXT_PUBLIC_USER_POOL_CLIENT_ID="$(output user_pool_client_id)"
NEXT_PUBLIC_PASSKEY_DOMAIN="$(output passkey_domain)"
export PAGES_BASE_URL NEXT_PUBLIC_API_URL NEXT_PUBLIC_AUTH_URL NEXT_PUBLIC_IMAGES_URL NEXT_PUBLIC_USER_POOL_CLIENT_ID
export NEXT_PUBLIC_PASSKEY_DOMAIN
export NEXT_PUBLIC_HOSTING=aws

scripts/frontend/build.sh

cd frontend/out
test -f index.html
test -f 404.html

# File names under _next/static carry a hash, so they never change. They go up first and old ones go last:
# at no moment does a page name a file that is not there.
static=(uv run aws s3 sync _next/static "$bucket/_next/static" --only-show-errors
  --cache-control "public, max-age=31536000, immutable")
"${static[@]}"
uv run aws s3 sync . "$bucket" --only-show-errors --delete --exclude "_next/static/*" \
  --cache-control "public, max-age=0, s-maxage=300, must-revalidate"
uv run aws cloudfront create-invalidation --distribution-id "$distribution" --paths "/*" \
  --query Invalidation.Status --output text
"${static[@]}" --delete

echo "Published: $site_url"
