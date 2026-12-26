"""An emulated table and bucket like those of infrastructure/."""

from typing import Any

import botocore.session
from moto.core import DEFAULT_ACCOUNT_ID
from moto.dynamodb.models import dynamodb_backends

from . import BUCKET, REGION, TABLE

_session = botocore.session.get_session()
table = _session.create_client("dynamodb")
s3 = _session.create_client("s3")


def create() -> None:
    """Create both. Works only while `mock_aws` is active."""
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


def take_changes() -> list[dict[str, Any]]:
    """Return what the stream has to tell, and empty it. The emulation copies all of it for every transaction."""
    shard: Any = dynamodb_backends[DEFAULT_ACCOUNT_ID][REGION].tables[TABLE].stream_shard
    records, shard.items = shard.items, []
    return [record.to_json() for record in records]
