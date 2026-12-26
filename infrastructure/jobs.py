"""Runs the sweep every 5 minutes: it purges what was deleted long enough ago and keeps one instance warm."""

import json

import pulumi_aws as aws
from function import function
from settings import prefix

rule = aws.cloudwatch.EventRule(
    f"{prefix}-sweep",
    description="Purge expired deletions",
    schedule_expression="rate(5 minutes)",
)
aws.lambda_.Permission(
    f"{prefix}-sweep",
    action="lambda:InvokeFunction",
    function=function.name,
    principal="events.amazonaws.com",
    source_arn=rule.arn,
)
aws.cloudwatch.EventTarget(
    f"{prefix}-sweep",
    rule=rule.name,
    arn=function.arn,
    input=json.dumps({"job": "sweep"}),
)
