#!/usr/bin/env bash
# Description: Run the integration tests against AWS in a stack of their own.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

if [ -z "${PULUMI_CONFIG_PASSPHRASE:-}" ] && [ -t 0 ]; then
  read -rsp "Enter PULUMI_CONFIG_PASSPHRASE: " PULUMI_CONFIG_PASSPHRASE
  echo
  export PULUMI_CONFIG_PASSPHRASE
fi

export PULUMI_BACKEND_URL="${PULUMI_BACKEND_URL:-s3://fairbuddy-pulumi-state}"

uv run pytest -m integration infrastructure/tests
