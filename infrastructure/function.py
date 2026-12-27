"""Defines the Lambda behind the API, its log group and exactly the rights it needs."""

import pulumi
import pulumi_aws as aws
from buckets import policy_document
from cognito import auth_url, pool
from dynamodb import INDEX, table
from hosting import public_url
from images import bucket
from roles import LOG_DAYS, ONLY_LAMBDA, ask_owner_and_pool, boundary, write_logs
from settings import max_accounts, prefix
from topic import topic
from vapid import push_key

role = aws.iam.Role(f"{prefix}-lambda", assume_role_policy=ONLY_LAMBDA, permissions_boundary=boundary)
log_group = aws.cloudwatch.LogGroup(
    f"{prefix}-lambda",
    name=f"/aws/lambda/{prefix}-api",
    retention_in_days=LOG_DAYS,
)


def permissions(arns: list[str]) -> str:
    """Return the policy for the log group, the table and the image bucket, and what a limit for accounts needs."""
    logs, items, images, *access = arns
    return policy_document(
        write_logs(logs),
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
        *(allow_accounts(*access) if access else []),
    )


def allow_accounts(pool_arn: str, topic_arn: str) -> list[dict[str, object]]:
    """Return the statements for a request for access: the owner hears of it, and may then let somebody in."""
    return [
        {"Effect": "Allow", "Action": "cognito-idp:AdminCreateUser", "Resource": pool_arn},
        *ask_owner_and_pool(pool_arn, topic_arn),
    ]


arns: list[pulumi.Input[str]] = [log_group.arn, table.arn, bucket.arn]
access: dict[str, pulumi.Input[str]] = {}
if max_accounts and topic:
    arns += [pool.arn, topic.arn]
    access = {
        "ACCOUNT_LIMIT": str(max_accounts),
        "TOPIC_ARN": topic.arn,
        "USER_POOL_ID": pool.id,
        # Where the link in the mail to the owner leads.
        "SITE_URL": public_url,
    }


aws.iam.RolePolicy(
    f"{prefix}-lambda",
    role=role.id,
    policy=pulumi.Output.all(*arns).apply(permissions),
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
            **access,
        },
    ),
)
