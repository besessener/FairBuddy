"""Defines the Lambda that Cognito asks before each sign-up, when `fairbuddy:maxAccounts` limits the accounts.

The browser signs up at Cognito, not at the API, so only here can somebody without an invitation be refused.
"""

import pulumi
import pulumi_aws as aws
from dynamodb import table
from roles import LOG_DAYS, ONLY_LAMBDA, boundary
from settings import max_accounts, prefix
from topic import topic

NAME = f"{prefix}-gate"

gate: aws.lambda_.Function | None = None
role: aws.iam.Role | None = None
log_group: aws.cloudwatch.LogGroup | None = None

if max_accounts and topic:
    role = aws.iam.Role(NAME, assume_role_policy=ONLY_LAMBDA, permissions_boundary=boundary)
    log_group = aws.cloudwatch.LogGroup(NAME, name=f"/aws/lambda/{NAME}", retention_in_days=LOG_DAYS)
    gate = aws.lambda_.Function(
        NAME,
        runtime=aws.lambda_.Runtime.PYTHON3D14,
        architectures=["arm64"],
        handler="fairbuddy_api.gate.lambda_handler",
        code=pulumi.FileArchive("../build/lambda/api"),
        role=role.arn,
        # More memory is a faster start, and nobody waits longer than Cognito does.
        memory_size=1024,
        timeout=5,
        logging_config=aws.lambda_.FunctionLoggingConfigArgs(log_format="Text", log_group=log_group.name),
        environment=aws.lambda_.FunctionEnvironmentArgs(
            variables={
                "TABLE_NAME": table.name,
                "ACCOUNT_LIMIT": str(max_accounts),
                "TOPIC_ARN": topic.arn,
                # Not the pool: it is made after this function. Cognito names it in each call.
            },
        ),
    )
