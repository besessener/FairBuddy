#!/usr/bin/env bash
# Description: Create the S3 bucket for the Pulumi state; $STATE_BUCKET names it.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bucket="${STATE_BUCKET:-fairbuddy-pulumi-state}"

uv run aws s3 mb "s3://$bucket"

uv run aws s3api put-bucket-versioning \
  --bucket "$bucket" \
  --versioning-configuration Status=Enabled

# Pulumi writes the whole state again with every step. This never deletes what is current.
uv run aws s3api put-bucket-lifecycle-configuration \
  --bucket "$bucket" \
  --lifecycle-configuration \
  '{"Rules": [{"ID": "old-versions", "Status": "Enabled", "Filter": {},
    "NoncurrentVersionExpiration": {"NoncurrentDays": 30},
    "Expiration": {"ExpiredObjectDeleteMarker": true}}]}'

uv run aws s3api put-bucket-encryption \
  --bucket "$bucket" \
  --server-side-encryption-configuration \
  '{"Rules": [{"ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "AES256"}}]}'

uv run aws s3api put-public-access-block \
  --bucket "$bucket" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

echo "Done. Use it with: export PULUMI_BACKEND_URL=s3://$bucket"
