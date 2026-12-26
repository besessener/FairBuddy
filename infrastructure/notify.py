"""Defines the second Lambda: it reads the stream of the table and tells people about changes to their balance.

The function of the API cannot do this: every change would wait for the push services of Apple, Google and others.
"""

import json

import pulumi
import pulumi_aws as aws
from buckets import policy_document
from dynamodb import table
from function import LOG_DAYS, ONLY_LAMBDA, boundary
from hosting import site_url as hosted_url
from settings import prefix, site_url
from vapid import key

NAME = f"{prefix}-notify"
# What a link says about how somebody uses a group, and nothing else of `USER#`.
LINK_ATTRIBUTES = ["pk", "sk", "seen", "archived", "muted"]
ACTIVITY = {"dynamodb": {"Keys": {"sk": {"S": [{"prefix": "ACT#"}]}}}}

role = aws.iam.Role(NAME, assume_role_policy=ONLY_LAMBDA, permissions_boundary=boundary)
log_group = aws.cloudwatch.LogGroup(NAME, name=f"/aws/lambda/{NAME}", retention_in_days=LOG_DAYS)


def keys_start_with(start: str) -> dict[str, object]:
    """Return the condition that every key of a request starts like this."""
    return {"ForAllValues:StringLike": {"dynamodb:LeadingKeys": [f"{start}*"]}}


def permissions(arns: list[str]) -> str:
    """Return the policy for the log group, the stream and a part of the table."""
    logs, stream, items = arns
    return policy_document(
        {
            "Effect": "Allow",
            "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
            "Resource": f"{logs}:*",
        },
        {
            "Effect": "Allow",
            "Action": ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator"],
            "Resource": stream,
        },
        {"Effect": "Allow", "Action": "dynamodb:ListStreams", "Resource": f"{items}/stream/*"},
        {
            "Effect": "Allow",
            "Action": "dynamodb:BatchGetItem",
            "Resource": items,
            "Condition": keys_start_with("GROUP#"),
        },
        {
            "Effect": "Allow",
            "Action": "dynamodb:BatchGetItem",
            "Resource": items,
            "Condition": {
                **keys_start_with("USER#"),
                "ForAllValues:StringEquals": {"dynamodb:Attributes": LINK_ATTRIBUTES},
                # A request that names no attributes would get all of them, payment details too.
                "StringEquals": {"dynamodb:Select": "SPECIFIC_ATTRIBUTES"},
            },
        },
        {
            "Effect": "Allow",
            "Action": ["dynamodb:Query", "dynamodb:DeleteItem"],
            "Resource": items,
            "Condition": keys_start_with("PUSH#"),
        },
    )


rights = aws.iam.RolePolicy(
    NAME,
    role=role.id,
    policy=pulumi.Output.all(log_group.arn, table.stream_arn, table.arn).apply(permissions),
)

notify = aws.lambda_.Function(
    NAME,
    runtime=aws.lambda_.Runtime.PYTHON3D14,
    architectures=["arm64"],
    handler="fairbuddy_api.notify.lambda_handler",
    code=pulumi.FileArchive("../build/lambda/notify"),
    role=role.arn,
    memory_size=512,
    # The account may run 10 functions at once. One that waits for a slow push service takes a place from the API.
    timeout=20,
    logging_config=aws.lambda_.FunctionLoggingConfigArgs(log_format="Text", log_group=log_group.name),
    environment=aws.lambda_.FunctionEnvironmentArgs(
        variables={
            "TABLE_NAME": table.name,
            # Where a tap leads: the address that people use, whoever hosts it.
            "SITE_URL": pulumi.Output.from_input(hosted_url or site_url).apply(lambda url: url.rstrip("/")),
            "PUSH_KEY": pulumi.Output.secret(key.private_key_pem),
        },
    ),
)

aws.lambda_.EventSourceMapping(
    NAME,
    event_source_arn=table.stream_arn,
    function_name=notify.arn,
    starting_position="LATEST",
    filter_criteria=aws.lambda_.EventSourceMappingFilterCriteriaArgs(
        filters=[aws.lambda_.EventSourceMappingFilterCriteriaFilterArgs(pattern=json.dumps(ACTIVITY))],
    ),
    batch_size=100,
    # Several changes in a row become one message, and what was undone at once becomes none.
    maximum_batching_window_in_seconds=20,
    parallelization_factor=1,
    # News of an hour ago is no news. Without these two, one bad record would hold up all others for a day.
    maximum_record_age_in_seconds=3600,
    maximum_retry_attempts=2,
    bisect_batch_on_function_error=True,
    # AWS looks whether the role may read the stream before it creates this.
    opts=pulumi.ResourceOptions(depends_on=[rights]),
)
