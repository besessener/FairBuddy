"""Defines the topic that writes to the owner of the site, at `fairbuddy:alertEmail`; without it there is none.

A module of its own, because the functions write to it and alarms.py watches the functions. The name says alarms, which
is how it began: with another one AWS would make a new topic, and the owner would have to confirm the address again.
"""

import pulumi_aws as aws
from settings import alert_email, prefix

topic: aws.sns.Topic | None = None
if alert_email:
    topic = aws.sns.Topic(f"{prefix}-alarms")
    aws.sns.TopicSubscription(f"{prefix}-alarms", topic=topic.arn, protocol="email", endpoint=alert_email)
