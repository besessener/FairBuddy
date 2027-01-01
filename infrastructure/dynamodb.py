"""Defines the single DynamoDB table."""

import pulumi_aws as aws
from settings import prefix, protect, stateful

INDEX = "gsi1"
# Per second, for the table and once more for the index. More than people need, and a lid on the bill: see
# docs/costs.md. An import of 50 entries takes 100 to 200 write units, with the longest notes 1,000.
READ_UNITS = 400
WRITE_UNITS = 300

table = aws.dynamodb.Table(
    prefix,
    attributes=[aws.dynamodb.TableAttributeArgs(name=name, type="S") for name in ("pk", "sk", "gsi1pk", "gsi1sk")],
    hash_key="pk",
    range_key="sk",
    global_secondary_indexes=[
        aws.dynamodb.TableGlobalSecondaryIndexArgs(
            name=INDEX,
            key_schemas=[
                aws.dynamodb.TableGlobalSecondaryIndexKeySchemaArgs(attribute_name="gsi1pk", key_type="HASH"),
                aws.dynamodb.TableGlobalSecondaryIndexKeySchemaArgs(attribute_name="gsi1sk", key_type="RANGE"),
            ],
            projection_type="ALL",
            on_demand_throughput=aws.dynamodb.TableGlobalSecondaryIndexOnDemandThroughputArgs(
                max_read_request_units=READ_UNITS,
                max_write_request_units=WRITE_UNITS,
            ),
        ),
    ],
    billing_mode="PAY_PER_REQUEST",
    on_demand_throughput=aws.dynamodb.TableOnDemandThroughputArgs(
        max_read_request_units=READ_UNITS,
        max_write_request_units=WRITE_UNITS,
    ),
    # What notify.py waits for. Only the keys: no name and no bank details leave the table this way.
    stream_enabled=True,
    stream_view_type="KEYS_ONLY",
    # The devices for push messages end here by themselves, in epoch seconds.
    ttl=aws.dynamodb.TableTtlArgs(attribute_name="until", enabled=True),
    point_in_time_recovery=aws.dynamodb.TablePointInTimeRecoveryArgs(enabled=True),
    deletion_protection_enabled=protect,
    opts=stateful,
)
