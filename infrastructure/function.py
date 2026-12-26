"""Defines the Lambda behind the API, its log group and exactly the rights it needs."""

import pulumi
import pulumi_aws as aws
from buckets import policy_document
from cognito import auth_url
from dynamodb import INDEX, table
from images import bucket
from settings import config, prefix
from vapid import push_key

# The most a role of this stack may ever do. GitHub deploys, and may make no role without it: see github/deploy.json.
boundary = (
    f"arn:aws:iam::{aws.get_caller_identity().account_id}:policy/{prefix}-boundary"
    if config.get_bool("boundary")
    else None
)

LOG_DAYS = 14
ONLY_LAMBDA = policy_document(
    {"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"},
)

role = aws.iam.Role(f"{prefix}-lambda", assume_role_policy=ONLY_LAMBDA, permissions_boundary=boundary)
log_group = aws.cloudwatch.LogGroup(
    f"{prefix}-lambda",
    name=f"/aws/lambda/{prefix}-api",
    retention_in_days=LOG_DAYS,
)


def permissions(arns: list[str]) -> str:
    """Return the policy for the log group, the table and the image bucket."""
    logs, items, images = arns
    return policy_document(
        {
            "Effect": "Allow",
            "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
            "Resource": f"{logs}:*",
        },
        {
            "Effect": "Allow",
            "Action": [
                f"dynamodb:{action}"
                for action in (
                    "GetItem",
                    "PutItem",
                    "UpdateItem",
                    "DeleteItem",
                    "Query",
                    "BatchGetItem",
                    "BatchWriteItem",
                    "ConditionCheckItem",
                )
            ],
            "Resource": items,
        },
        {"Effect": "Allow", "Action": "dynamodb:Query", "Resource": f"{items}/index/{INDEX}"},
        {
            "Effect": "Allow",
            "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
            "Resource": [f"{images}/pending/*", f"{images}/images/*"],
        },
        # Without it S3 answers 403 instead of 404 for an upload that never happened.
        {"Effect": "Allow", "Action": "s3:ListBucket", "Resource": images},
    )


aws.iam.RolePolicy(
    f"{prefix}-lambda",
    role=role.id,
    policy=pulumi.Output.all(log_group.arn, table.arn, bucket.arn).apply(permissions),
)

function = aws.lambda_.Function(
    f"{prefix}-lambda",
    runtime=aws.lambda_.Runtime.PYTHON3D14,
    architectures=["arm64"],
    handler="fairbuddy_api.main.lambda_handler",
    code=pulumi.FileArchive("../build/lambda/api"),
    role=role.arn,
    memory_size=1024,
    timeout=10,
    logging_config=aws.lambda_.FunctionLoggingConfigArgs(log_format="Text", log_group=log_group.name),
    environment=aws.lambda_.FunctionEnvironmentArgs(
        variables={
            "TABLE_NAME": table.name,
            "IMAGES_BUCKET": bucket.id,
            "AUTH_URL": auth_url,
            # Only the public one: it stays with each device, to tell which of them a new pair has cut off.
            "PUSH_PUBLIC_KEY": push_key,
        },
    ),
)
