"""Hosts the site on CloudFront when `fairbuddy:hostSite` is true; otherwise GitHub Pages does it.

Not called `site.py`: Python has already loaded its own `site` module by the time this program starts.

The distribution needs nothing from the API or the image bucket, and both take their CORS origins from here,
so one deployment creates everything. That is also why the content security policy with the API's address
sits in the HTML files and not in the headers below.
"""

from pathlib import Path

import pulumi
import pulumi_aws as aws
from buckets import https_only, policy_document, private_bucket
from certificate import certificate_arn
from cname import cname
from settings import app_origins, cloudflare_zone, domain, host_site, prefix
from settings import site_url as other_url

CACHING_OPTIMIZED = "658327ea-f89d-4fab-a63d-7e88639e58f6"
TWO_YEARS = 63072000
ORIGIN_ID = "site"

site_url: pulumi.Output[str] | None = None
site_bucket: pulumi.Output[str] | None = None
site_distribution_id: pulumi.Output[str] | None = None
origins: list[pulumi.Input[str]] = [*app_origins]
site_record: pulumi.Output[str] | None = None

if host_site:
    bucket = private_bucket(f"{prefix}-site", force_destroy=True)

    access = aws.cloudfront.OriginAccessControl(
        f"{prefix}-site",
        origin_access_control_origin_type="s3",
        signing_behavior="always",
        signing_protocol="sigv4",
    )
    index = aws.cloudfront.Function(
        f"{prefix}-index",
        runtime="cloudfront-js-2.0",
        comment="Maps directory URLs to index.html",
        code=(Path(__file__).parent / "directory-index.js").read_text(encoding="utf-8"),
    )
    headers = aws.cloudfront.ResponseHeadersPolicy(
        f"{prefix}-site",
        security_headers_config=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigArgs(
            strict_transport_security=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigStrictTransportSecurityArgs(
                access_control_max_age_sec=TWO_YEARS,
                include_subdomains=True,
                override=True,
            ),
            content_type_options=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigContentTypeOptionsArgs(
                override=True,
            ),
            frame_options=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigFrameOptionsArgs(
                frame_option="DENY",
                override=True,
            ),
            referrer_policy=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigReferrerPolicyArgs(
                referrer_policy="strict-origin-when-cross-origin",
                override=True,
            ),
            content_security_policy=aws.cloudfront.ResponseHeadersPolicySecurityHeadersConfigContentSecurityPolicyArgs(
                content_security_policy="frame-ancestors 'none'",
                override=True,
            ),
        ),
        custom_headers_config=aws.cloudfront.ResponseHeadersPolicyCustomHeadersConfigArgs(
            items=[
                aws.cloudfront.ResponseHeadersPolicyCustomHeadersConfigItemArgs(header=name, value=value, override=True)
                for name, value in {
                    "Cross-Origin-Opener-Policy": "same-origin",
                    "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
                }.items()
            ],
        ),
    )

    distribution = aws.cloudfront.Distribution(
        f"{prefix}-site",
        comment=f"{prefix} site",
        aliases=[domain] if domain else [],
        enabled=True,
        is_ipv6_enabled=True,
        http_version="http2and3",
        price_class="PriceClass_100",
        default_root_object="index.html",
        origins=[
            aws.cloudfront.DistributionOriginArgs(
                origin_id=ORIGIN_ID,
                domain_name=bucket.bucket_regional_domain_name,
                origin_access_control_id=access.id,
            ),
        ],
        # The time in the cache comes from the Cache-Control header that publish-site gives each file.
        default_cache_behavior=aws.cloudfront.DistributionDefaultCacheBehaviorArgs(
            target_origin_id=ORIGIN_ID,
            viewer_protocol_policy="redirect-to-https",
            allowed_methods=["GET", "HEAD"],
            cached_methods=["GET", "HEAD"],
            compress=True,
            cache_policy_id=CACHING_OPTIMIZED,
            response_headers_policy_id=headers.id,
            function_associations=[
                aws.cloudfront.DistributionDefaultCacheBehaviorFunctionAssociationArgs(
                    event_type="viewer-request",
                    function_arn=index.arn,
                ),
            ],
        ),
        ordered_cache_behaviors=[
            aws.cloudfront.DistributionOrderedCacheBehaviorArgs(
                path_pattern="/_next/static/*",
                target_origin_id=ORIGIN_ID,
                viewer_protocol_policy="redirect-to-https",
                allowed_methods=["GET", "HEAD"],
                cached_methods=["GET", "HEAD"],
                compress=True,
                cache_policy_id=CACHING_OPTIMIZED,
                response_headers_policy_id=headers.id,
            ),
        ],
        # S3 answers 403 for a missing file, because CloudFront may read objects but not list the bucket.
        custom_error_responses=[
            aws.cloudfront.DistributionCustomErrorResponseArgs(
                error_code=403,
                response_code=404,
                response_page_path="/404.html",
                error_caching_min_ttl=60,
            ),
        ],
        restrictions=aws.cloudfront.DistributionRestrictionsArgs(
            geo_restriction=aws.cloudfront.DistributionRestrictionsGeoRestrictionArgs(restriction_type="none"),
        ),
        viewer_certificate=aws.cloudfront.DistributionViewerCertificateArgs(
            acm_certificate_arn=certificate_arn,
            ssl_support_method="sni-only",
            minimum_protocol_version="TLSv1.2_2021",
        )
        if domain
        else aws.cloudfront.DistributionViewerCertificateArgs(cloudfront_default_certificate=True),
    )

    aws.s3.BucketPolicy(
        f"{prefix}-site",
        bucket=bucket.id,
        policy=pulumi.Output.all(bucket.arn, distribution.arn).apply(
            lambda arns: policy_document(
                https_only(arns[0]),
                {
                    "Sid": "CloudFrontReads",
                    "Effect": "Allow",
                    "Principal": {"Service": "cloudfront.amazonaws.com"},
                    "Action": "s3:GetObject",
                    "Resource": f"{arns[0]}/*",
                    "Condition": {"StringEquals": {"AWS:SourceArn": arns[1]}},
                },
            ),
        ),
    )

    own_url = distribution.domain_name.apply(lambda name: f"https://{name}")
    # It goes on working beside a domain, for whoever still has to save something from there.
    origins.append(own_url)
    site_url = pulumi.Output.from_input(f"https://{domain}") if domain else own_url
    site_bucket = bucket.id
    site_distribution_id = distribution.id
    if domain:
        origins.append(site_url)
    if domain and cloudflare_zone:
        cname("site", domain, distribution.domain_name)
    elif domain:
        site_record = pulumi.Output.concat(domain, " CNAME ", distribution.domain_name)

# The address that people use, whoever hosts it.
public_url = pulumi.Output.from_input(site_url or other_url).apply(lambda url: url.rstrip("/"))
