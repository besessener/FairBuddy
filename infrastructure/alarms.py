"""Sends alarms and budget warnings to `fairbuddy:alertEmail`; without that setting there are none."""

import pulumi_aws as aws
from api import REQUESTS_PER_SECOND, api
from dynamodb import WRITE_UNITS, table
from function import function
from function import log_group as api_log
from gate import gate
from gate import log_group as gate_log
from notify import notify
from settings import alert_email, config, prefix
from topic import topic

FIVE_MINUTES = 300
DRIFT_METRIC = "BalanceDrift"
GATE_METRIC = "GateFailures"
# A fifth of what the table takes. At the limit itself the API answers with 503, and the alarm "5xx" sees that.
MANY_WRITES = WRITE_UNITS * FIVE_MINUTES // 5
# A third of what the API lets through. None of the other alarms sees somebody who only reads.
MANY_REQUESTS = REQUESTS_PER_SECOND * FIVE_MINUTES // 3

budget_usd = config.get_int("monthlyBudgetUsd") or 10

filters = [("balance-drift", api_log, '"balance_drift"', DRIFT_METRIC)]
gate_alarms = []
if gate and gate_log:
    # The metric Errors would not do: the gate refuses somebody by raising an exception, and that is all in order.
    filters += [
        ("gate-errors", gate_log, 'ERROR -"ACCESS_INVITE" -"ACCESS_FULL"', GATE_METRIC),
        ("gate-timeouts", gate_log, '"Task timed out"', GATE_METRIC),
    ]
    gate_alarms = [
        ("gate-errors", prefix, GATE_METRIC, None, 1, "The gate failed, so an invitation did not help."),
        # Sign-ups go to Cognito and not through our API, so no other alarm sees a flood of them.
        ("gate-requests", "AWS/Lambda", "Invocations", {"FunctionName": gate.name}, 500, "Many tries to sign up."),
    ]

if topic and alert_email:
    for name, log_group, pattern, metric in filters:
        aws.cloudwatch.LogMetricFilter(
            f"{prefix}-{name}",
            log_group_name=log_group.name,
            pattern=pattern,
            metric_transformation=aws.cloudwatch.LogMetricFilterMetricTransformationArgs(
                namespace=prefix,
                name=metric,
                value="1",
            ),
        )

    for name, namespace, metric, dimensions, threshold, meaning in (
        ("errors", "AWS/Lambda", "Errors", {"FunctionName": function.name}, 1, "The Lambda failed or timed out."),
        ("throttles", "AWS/Lambda", "Throttles", {"FunctionName": function.name}, 1, "Lambda ran out of concurrency."),
        ("notify-errors", "AWS/Lambda", "Errors", {"FunctionName": notify.name}, 1, "Push messages were not sent."),
        ("5xx", "AWS/ApiGateway", "5xx", {"ApiId": api.id}, 5, "The API answers with server errors."),
        ("4xx", "AWS/ApiGateway", "4xx", {"ApiId": api.id}, 500, "Many refused requests: an attack or a broken build."),
        ("requests", "AWS/ApiGateway", "Count", {"ApiId": api.id}, MANY_REQUESTS, "Many requests, which cost money."),
        (
            "writes",
            "AWS/DynamoDB",
            "ConsumedWriteCapacityUnits",
            {"TableName": table.name},
            MANY_WRITES,
            "Somebody writes a lot, which costs money.",
        ),
        ("balance-drift", prefix, DRIFT_METRIC, None, 1, "The balances of a group do not add up to 0."),
        *gate_alarms,
    ):
        aws.cloudwatch.MetricAlarm(
            f"{prefix}-{name}",
            alarm_description=f"{meaning} See docs/runbook.md.",
            namespace=namespace,
            metric_name=metric,
            dimensions=dimensions,
            statistic="Sum",
            period=FIVE_MINUTES,
            # Over only after a quiet hour. Otherwise a stranger could send a mail every five minutes.
            evaluation_periods=12,
            datapoints_to_alarm=1,
            comparison_operator="GreaterThanOrEqualToThreshold",
            threshold=threshold,
            treat_missing_data="notBreaching",
            alarm_actions=[topic.arn],
            ok_actions=[topic.arn],
        )

    aws.budgets.Budget(
        prefix,
        budget_type="COST",
        limit_amount=str(budget_usd),
        limit_unit="USD",
        time_unit="MONTHLY",
        notifications=[
            aws.budgets.BudgetNotificationArgs(
                comparison_operator="GREATER_THAN",
                notification_type=kind,
                threshold=percent,
                threshold_type="PERCENTAGE",
                subscriber_email_addresses=[alert_email],
            )
            for kind, percent in (("ACTUAL", 80), ("FORECASTED", 100))
        ],
    )
