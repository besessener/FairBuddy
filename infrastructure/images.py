"""Defines the private bucket for receipts and for photos of groups and people."""

import pulumi_aws as aws
from buckets import https_only, policy_document, private_bucket
from hosting import origins
from settings import prefix, protect, stateful

name = f"{prefix}-images"
bucket = private_bucket(name, force_destroy=not protect, opts=stateful)
versioning = aws.s3.BucketVersioning(
    name,
    bucket=bucket.id,
    versioning_configuration=aws.s3.BucketVersioningVersioningConfigurationArgs(status="Enabled"),
)
aws.s3.BucketPolicy(
    name,
    bucket=bucket.id,
    policy=bucket.arn.apply(lambda arn: policy_document(https_only(arn))),
)
aws.s3.BucketLifecycleConfiguration(
    name,
    bucket=versioning.bucket,
    rules=[
        aws.s3.BucketLifecycleConfigurationRuleArgs(
            id="uploads-never-attached",
            status="Enabled",
            filter=aws.s3.BucketLifecycleConfigurationRuleFilterArgs(prefix="pending/"),
            expiration=aws.s3.BucketLifecycleConfigurationRuleExpirationArgs(days=1),
            # An upload form works more than once within its five minutes, and each time leaves another version.
            noncurrent_version_expiration=aws.s3.BucketLifecycleConfigurationRuleNoncurrentVersionExpirationArgs(
                noncurrent_days=1,
            ),
        ),
        aws.s3.BucketLifecycleConfigurationRuleArgs(
            # Whoever removes their face wants it gone. The shorter of two rules counts.
            id="old-faces",
            status="Enabled",
            filter=aws.s3.BucketLifecycleConfigurationRuleFilterArgs(prefix="images/face-"),
            noncurrent_version_expiration=aws.s3.BucketLifecycleConfigurationRuleNoncurrentVersionExpirationArgs(
                noncurrent_days=1,
            ),
        ),
        aws.s3.BucketLifecycleConfigurationRuleArgs(
            id="old-versions",
            status="Enabled",
            filter=aws.s3.BucketLifecycleConfigurationRuleFilterArgs(prefix=""),
            expiration=aws.s3.BucketLifecycleConfigurationRuleExpirationArgs(expired_object_delete_marker=True),
            noncurrent_version_expiration=aws.s3.BucketLifecycleConfigurationRuleNoncurrentVersionExpirationArgs(
                noncurrent_days=30,
            ),
        ),
    ],
)
aws.s3.BucketCorsConfiguration(
    name,
    bucket=bucket.id,
    cors_rules=[
        aws.s3.BucketCorsConfigurationCorsRuleArgs(
            allowed_origins=origins,
            allowed_methods=["GET", "POST"],
            max_age_seconds=3600,
        ),
    ],
)

images_url = bucket.bucket_regional_domain_name.apply(lambda domain: f"https://{domain}")
