"""What every bucket of the stack has in common: private, encrypted, HTTPS only."""

import json
from typing import TYPE_CHECKING

import pulumi_aws as aws

if TYPE_CHECKING:
    import pulumi


def private_bucket(
    name: str,
    *,
    force_destroy: bool,
    opts: pulumi.ResourceOptions | None = None,
) -> aws.s3.Bucket:
    """Create a bucket without public access and with SSE-S3."""
    bucket = aws.s3.Bucket(name, force_destroy=force_destroy, opts=opts)
    aws.s3.BucketPublicAccessBlock(
        name,
        bucket=bucket.id,
        block_public_acls=True,
        block_public_policy=True,
        ignore_public_acls=True,
        restrict_public_buckets=True,
    )
    aws.s3.BucketServerSideEncryptionConfiguration(
        name,
        bucket=bucket.id,
        rules=[
            aws.s3.BucketServerSideEncryptionConfigurationRuleArgs(
                apply_server_side_encryption_by_default=aws.s3.BucketServerSideEncryptionConfigurationRuleApplyServerSideEncryptionByDefaultArgs(
                    sse_algorithm="AES256",
                ),
            ),
        ],
    )
    return bucket


def https_only(arn: str) -> dict[str, object]:
    """Return the policy statement that refuses plain HTTP."""
    return {
        "Sid": "HttpsOnly",
        "Effect": "Deny",
        "Principal": "*",
        "Action": "s3:*",
        "Resource": [arn, f"{arn}/*"],
        "Condition": {"Bool": {"aws:SecureTransport": "false"}},
    }


def policy_document(*statements: dict[str, object]) -> str:
    """Return the statements as a policy."""
    return json.dumps({"Version": "2012-10-17", "Statement": statements})
