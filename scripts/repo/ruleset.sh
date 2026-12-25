#!/usr/bin/env bash
# Description: Apply .github/rulesets/main.json to the GitHub repository (admins only, never in CI).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

file=".github/rulesets/main.json"
name="Protect main"
repository="${1:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"

read -rp "Apply $file to $repository? [y/N] " answer
[ "$answer" = "y" ] || exit 1

id="$(gh api "repos/$repository/rulesets" --jq ".[] | select(.name == \"$name\") | .id")"
if [ -n "$id" ]; then
  gh api --method PUT "repos/$repository/rulesets/$id" --input "$file" --jq ._links.html.href
else
  gh api --method POST "repos/$repository/rulesets" --input "$file" --jq ._links.html.href
fi
