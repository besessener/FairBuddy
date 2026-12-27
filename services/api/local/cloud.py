"""An emulated table, bucket and topic like those of infrastructure/."""

import os
from typing import Any

import botocore.session
from moto.core import DEFAULT_ACCOUNT_ID
from moto.dynamodb.models import dynamodb_backends
from moto.sns.models import sns_backends

from . import BUCKET, REGION, TABLE, TOPIC

_session = botocore.session.get_session()
table = _session.create_client("dynamodb")
s3 = _session.create_client("s3")
_sns = _session.create_client("sns")


def create() -> None:
    """Create all of it. Works only while `mock_aws` is active."""
    table.create_table(
        TableName=TABLE,
        AttributeDefinitions=[
            {"AttributeName": name, "AttributeType": "S"} for name in ("pk", "sk", "gsi1pk", "gsi1sk")
        ],
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
        GlobalSecondaryIndexes=[
            {
                "IndexName": "gsi1",
                "KeySchema": [
                    {"AttributeName": "gsi1pk", "KeyType": "HASH"},
                    {"AttributeName": "gsi1sk", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            },
        ],
        BillingMode="PAY_PER_REQUEST",
        StreamSpecification={"StreamEnabled": True, "StreamViewType": "KEYS_ONLY"},
    )
    s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})
    _sns.create_topic(Name=TOPIC)


def take_changes() -> list[dict[str, Any]]:
    """Return what the stream has to tell, and empty it. The emulation copies all of it for every transaction."""
    shard: Any = dynamodb_backends[DEFAULT_ACCOUNT_ID][REGION].tables[TABLE].stream_shard
    records, shard.items = shard.items, []
    return [record.to_json() for record in records]


def take_mails() -> list[dict[str, str]]:
    """Return the emails to the owner of the site, and forget them."""
    topic: Any = sns_backends[DEFAULT_ACCOUNT_ID][REGION].topics[os.environ["TOPIC_ARN"]]
    sent, topic.sent_notifications = topic.sent_notifications, []
    return [{"subject": subject, "text": text} for _, text, subject, *_ in sent]
