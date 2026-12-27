"""Holds back whoever floods the site. The free plan of CloudFront asks for a firewall and includes it."""

import pulumi_aws as aws
from settings import free_plan, prefix

# Everything about CloudFront lives there.
REGION = "us-east-1"
# A first visit is up to 125, and a whole school may share one address.
REQUESTS_IN_5_MINUTES = 10_000

firewall_arn = None

if free_plan:
    firewall_arn = aws.wafv2.WebAcl(
        f"{prefix}-site",
        region=REGION,
        scope="CLOUDFRONT",
        default_action=aws.wafv2.WebAclDefaultActionArgs(allow=aws.wafv2.WebAclDefaultActionAllowArgs()),
        rules=[
            aws.wafv2.WebAclRuleArgs(
                name="flood",
                priority=0,
                statement=aws.wafv2.WebAclRuleStatementArgs(
                    rate_based_statement=aws.wafv2.WebAclRuleStatementRateBasedStatementArgs(
                        aggregate_key_type="IP",
                        evaluation_window_sec=300,
                        limit=REQUESTS_IN_5_MINUTES,
                    ),
                ),
                action=aws.wafv2.WebAclRuleActionArgs(block=aws.wafv2.WebAclRuleActionBlockArgs()),
                visibility_config=aws.wafv2.WebAclRuleVisibilityConfigArgs(
                    cloudwatch_metrics_enabled=True,
                    metric_name="flood",
                    sampled_requests_enabled=False,
                ),
            ),
        ],
        visibility_config=aws.wafv2.WebAclVisibilityConfigArgs(
            cloudwatch_metrics_enabled=True,
            metric_name=f"{prefix}-site",
            sampled_requests_enabled=False,
        ),
    ).arn
