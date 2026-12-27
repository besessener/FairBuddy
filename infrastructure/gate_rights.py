"""Says what the gate may do, and that only our user pool may ask it.

A module of its own, because it needs the pool, and the pool needs the gate.
"""

import pulumi
import pulumi_aws as aws
from buckets import policy_document
from cognito import pool
from dynamodb import table
from gate import NAME, gate, log_group, role
from roles import ask_owner_and_pool, keys_start_with, write_logs
from topic import topic


def allow_items(table_arn: str, action: str, start: str) -> dict[str, object]:
    """Return the statement for one action on the items whose key starts like this."""
    return {
        "Effect": "Allow",
        "Action": f"dynamodb:{action}",
        "Resource": table_arn,
        "Condition": keys_start_with(start),
    }


def permissions(arns: list[str]) -> str:
    """Return the policy for the log group, a part of the table, the user pool and the topic."""
    logs, items, pool_arn, topic_arn = arns
    return policy_document(
        write_logs(logs),
        # An invitation leads to its group.
        allow_items(items, "GetItem", "INVITE#"),
        allow_items(items, "BatchGetItem", "GROUP#"),
        # Remembers that the owner was told how full it is.
        allow_items(items, "PutItem", "ACCESS#"),
        *ask_owner_and_pool(pool_arn, topic_arn),
    )


if gate and role and log_group and topic:
    aws.iam.RolePolicy(
        NAME,
        role=role.id,
        policy=pulumi.Output.all(log_group.arn, table.arn, pool.arn, topic.arn).apply(permissions),
    )
    aws.lambda_.Permission(
        NAME,
        action="lambda:InvokeFunction",
        function=gate.name,
        principal="cognito-idp.amazonaws.com",
        source_arn=pool.arn,
    )
