#!/usr/bin/env bash
# Description: List the commits of this branch that carry no signature and fail if there are any.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# In the pre-push hook, prek names what is pushed.
from="${PRE_COMMIT_FROM_REF:-${1:-origin/main}}"
to="${PRE_COMMIT_TO_REF:-HEAD}"

# Not `git log --format=%G?`: that says "no signature" for SSH signatures too, unless signers are configured.
unsigned=0
for commit in $(git rev-list "$from..$to"); do
  if [[ "$(git cat-file commit "$commit" | sed '/^$/q')" != *$'\n'gpgsig* ]]; then
    git --no-pager log -1 --format='%h %s' "$commit"
    unsigned=1
  fi
done

if [ "$unsigned" -eq 1 ]; then
  echo "These commits are not signed, and main accepts only signed ones." >&2
  echo "Set signing up with ./buddy.sh repo signing, then: git rebase --exec 'git commit --amend --no-edit -S' $from" >&2
  exit 1
fi
