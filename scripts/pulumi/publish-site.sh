#!/usr/bin/env bash
# Description: Build the site for the stack $STACK and publish it on its CloudFront address (needs fairbuddy:hostSite). With "built", publish what is in frontend/out.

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

if [ "${1:-}" != built ]; then
  settings="$(scripts/pulumi/site-settings.sh)"
  while IFS= read -r setting; do export "${setting?}"; done <<< "$settings"
  scripts/frontend/build.sh
fi

# Never from inside this folder: uv would follow a pyproject.toml there, which is as foreign as every package that had
# a hand in the build.
out="frontend/out"
test -f "$out/index.html"
test -f "$out/404.html"

# File names under _next/static carry a hash, so they never change. They go up first and old ones go last:
# at no moment does a page name a file that is not there. A link could lead to a file of this machine.
static=(uv run aws s3 sync "$out/_next/static" "$bucket/_next/static" --only-show-errors --no-follow-symlinks
  --cache-control "public, max-age=31536000, immutable")
"${static[@]}"
uv run aws s3 sync "$out" "$bucket" --only-show-errors --no-follow-symlinks --delete --exclude "_next/static/*" \
  --cache-control "public, max-age=0, s-maxage=300, must-revalidate"
uv run aws cloudfront create-invalidation --distribution-id "$distribution" --paths "/*" \
  --query Invalidation.Status --output text
"${static[@]}" --delete

echo "Published: $site_url"
