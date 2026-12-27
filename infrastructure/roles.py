"""What the roles of all Lambdas have in common: who may take them, how far they may ever go, and their logs."""

import pulumi_aws as aws
from buckets import policy_document
from settings import config, prefix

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


def write_logs(log_group: str) -> dict[str, object]:
    """Return the statement that lets a function write to its log group."""
    return {
        "Effect": "Allow",
        "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
        "Resource": f"{log_group}:*",
    }


def ask_owner_and_pool(pool: str, topic: str) -> list[dict[str, object]]:
    """Return the statements that let a function count the accounts and write to the owner."""
    return [
        {"Effect": "Allow", "Action": "cognito-idp:DescribeUserPool", "Resource": pool},
        {"Effect": "Allow", "Action": "sns:Publish", "Resource": topic},
    ]


def keys_start_with(start: str) -> dict[str, object]:
    """Return the condition that every key of a request starts like this."""
    return {"ForAllValues:StringLike": {"dynamodb:LeadingKeys": [f"{start}*"]}}
