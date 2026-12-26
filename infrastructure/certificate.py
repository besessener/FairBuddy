"""Proves that `fairbuddy:domain` belongs to whoever deploys, so that CloudFront may serve the site under this name."""

import pulumi
import pulumi_aws as aws
from cname import cname
from settings import cloudflare_zone, domain, prefix

# CloudFront takes certificates from there only.
REGION = "us-east-1"

certificate_arn: pulumi.Output[str] | None = None
certificate_record: pulumi.Output[str] | None = None

if domain:
    certificate = aws.acm.Certificate(f"{prefix}-site", domain_name=domain, validation_method="DNS", region=REGION)
    proof = certificate.domain_validation_options[0]
    # AWS ends names with a dot, Cloudflare does not.
    name = proof.resource_record_name.apply(lambda text: text.rstrip("."))
    target = proof.resource_record_value.apply(lambda text: text.rstrip("."))
    entries = []
    if cloudflare_zone:
        entries.append(cname("certificate", name, target))
    else:
        certificate_record = pulumi.Output.concat(name, " CNAME ", target)
        certificate_record.apply(lambda entry: pulumi.log.info(f"Add this DNS entry and leave it there: {entry}"))

    # Waits until AWS has seen the entry, but gives up before GitHub stops the job: that would leave the stack locked.
    issued = aws.acm.CertificateValidation(
        f"{prefix}-site",
        certificate_arn=certificate.arn,
        region=REGION,
        opts=pulumi.ResourceOptions(depends_on=entries, custom_timeouts=pulumi.CustomTimeouts(create="20m")),
    )
    certificate_arn = issued.certificate_arn
