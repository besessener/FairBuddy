#!/usr/bin/env bash
# Description: Print the version of the Pulumi command that belongs to the package in uv.lock.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# Without a match it fails: the action for Pulumi would then take the newest one.
sed -n '/^name = "pulumi"$/{n;s/^version = "\(.*\)"$/\1/p;}' uv.lock | grep .
