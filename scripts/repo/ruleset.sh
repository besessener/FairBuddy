#!/usr/bin/env bash
# Description: Apply .github/rulesets/main.json to the GitHub repository <owner/name> and allow auto-merge (admins only, never in CI).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

file=".github/rulesets/main.json"
name="Protect main"
# No default: in a clone of a fork, gh may take the repository that the fork comes from.
repository="${1:?Name the repository, such as octocat/FairBuddy}"

read -rp "Apply $file to $repository and allow auto-merge there? [y/N] " answer
[ "$answer" = "y" ] || exit 1

id="$(gh api "repos/$repository/rulesets" --jq ".[] | select(.name == \"$name\") | .id")"
if [ -n "$id" ]; then
  gh api --method PUT "repos/$repository/rulesets/$id" --input "$file" --jq ._links.html.href
else
  gh api --method POST "repos/$repository/rulesets" --input "$file" --jq ._links.html.href
fi

# After the rules, never before: without required checks an auto-merge waits for nothing.
gh api --method PATCH "repos/$repository" -F allow_auto_merge=true --jq '"Auto-merge allowed: \(.allow_auto_merge)"'
