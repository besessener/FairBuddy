#!/usr/bin/env bash
# Description: Sign every commit of this clone with an SSH key (default ~/.ssh/id_ed25519.pub).

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

key="${1:-$HOME/.ssh/id_ed25519.pub}"

if [ ! -f "$key" ]; then
  echo "Error: no public key at $key. Create one with: ssh-keygen -t ed25519" >&2
  exit 1
fi

git config --local gpg.format ssh
git config --local user.signingkey "$key"
git config --local commit.gpgsign true
git config --local tag.gpgsign true

echo "Commits in this clone are signed with $key."
echo "GitHub shows them as verified once the key is added there as a signing key: https://github.com/settings/ssh/new"
