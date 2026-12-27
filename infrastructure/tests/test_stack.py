"""Builds the whole program against Pulumi mocks: no engine, no AWS."""

import asyncio
import json
import re
import runpy
import subprocess
import sys
from fnmatch import fnmatchcase as fnmatch
from functools import cache
from pathlib import Path
from typing import NamedTuple

import pytest
import yaml
from botocore.session import Session
from pulumi import runtime
from pulumi.runtime import mocks, rpc
from pulumi.runtime.settings import ROOT
from pulumi.runtime.stack import run_in_stack

INFRASTRUCTURE = Path(__file__).parents[1]
MODULES = {path.stem for path in INFRASTRUCTURE.glob("*.py")} - {"__init__"}

BUCKET = "aws:s3/bucket:Bucket"
STATEFUL = {
    "aws:dynamodb/table:Table",
    "aws:cognito/userPool:UserPool",
    "tls:index/privateKey:PrivateKey",
    f"{BUCKET}/images",
}
STATELESS = {
    "aws:acm/certificate:Certificate",
    "aws:acm/certificateValidation:CertificateValidation",
    "aws:apigatewayv2/api:Api",
    "aws:apigatewayv2/authorizer:Authorizer",
    "aws:apigatewayv2/integration:Integration",
    "aws:apigatewayv2/route:Route",
    "aws:apigatewayv2/stage:Stage",
    "aws:budgets/budget:Budget",
    "aws:cloudfront/distribution:Distribution",
    "aws:cloudfront/function:Function",
    "aws:cloudfront/originAccessControl:OriginAccessControl",
    "aws:cloudwatch/eventRule:EventRule",
    "aws:cloudwatch/eventTarget:EventTarget",
    "aws:cloudwatch/logGroup:LogGroup",
    "aws:cloudwatch/logMetricFilter:LogMetricFilter",
    "aws:cloudwatch/metricAlarm:MetricAlarm",
    "aws:cognito/userPoolClient:UserPoolClient",
    "aws:iam/role:Role",
    "aws:iam/rolePolicy:RolePolicy",
    "aws:lambda/eventSourceMapping:EventSourceMapping",
    "aws:lambda/function:Function",
    "aws:lambda/permission:Permission",
    "aws:pricingplanmanager/subscription:Subscription",
    "aws:s3/bucketCorsConfiguration:BucketCorsConfiguration",
    "aws:s3/bucketLifecycleConfiguration:BucketLifecycleConfiguration",
    "aws:s3/bucketPolicy:BucketPolicy",
    "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
    "aws:s3/bucketServerSideEncryptionConfiguration:BucketServerSideEncryptionConfiguration",
    "aws:s3/bucketVersioning:BucketVersioning",
    "aws:sns/topic:Topic",
    "aws:sns/topicSubscription:TopicSubscription",
    "aws:wafv2/webAcl:WebAcl",
    "cloudflare:index/dnsRecord:DnsRecord",
    f"{BUCKET}/site",
}

TABLE = "arn:aws:aws:dynamodb/table:Table:fairbuddy-test"
SITE = "https://nobuddy.org"
LOCALHOST = "http://localhost:3000"
CLOUDFRONT = "https://d111111abcdef8.cloudfront.net"
# A key pair that signs nothing: the public half as the provider gives it, and as browsers take it.
PUBLIC_PEM = """\
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE2FIU7Vcvf0KsH8KQ2PJbiC96qwtq
EzfCtEFA0D1vqf2/UF5oVdzTBlfpz85HrBOYHCc03L2bJycgNA3PmqLFCg==
-----END PUBLIC KEY-----
"""
POOL = "arn:aws:aws:cognito/userPool:UserPool:fairbuddy-test"
TOPIC = "arn:aws:aws:sns/topic:Topic:fairbuddy-test-alarms"
POINT = "BNhSFO1XL39CrB_CkNjyW4gveqsLahM3wrRBQNA9b6n9v1BeaFXc0wZX6c_OR6wTmBwnNNy9mycnIDQNz5qixQo"
ALARMS = {"alertEmail": "alerts@example.com"}
EVERYTHING = {"hostSite": "true", **ALARMS}
LIMITED = {**EVERYTHING, "maxAccounts": "100"}
AT_CLOUDFLARE = {**EVERYTHING, "domain": "fair.example.com", "cloudflareZone": "zone"}


class Resource(NamedTuple):
    type: str
    name: str
    inputs: dict
    protect: bool


class Stack(NamedTuple):
    resources: list[Resource]
    outputs: dict

    def all(self, type_: str) -> list[Resource]:
        return [resource for resource in self.resources if resource.type == type_]

    def one(self, type_: str, name: str = "") -> Resource:
        (found,) = [resource for resource in self.all(type_) if resource.name.endswith(name)]
        return found


class Aws(mocks.Mocks):
    def call(self, args):
        if args.token == "aws:index/getCallerIdentity:getCallerIdentity":  # noqa: S105
            return {"accountId": "123456789012"}
        raise NotImplementedError(args.token)

    def new_resource(self, args):
        region = "eu-central-1"
        computed = {
            "aws:acm/certificate:Certificate": {
                "domainValidationOptions": [
                    {
                        "resourceRecordName": f"_a.{args.inputs.get('domainName')}.",
                        "resourceRecordValue": "_b.acm-validations.aws.",
                    },
                ],
            },
            "aws:acm/certificateValidation:CertificateValidation": {"certificateArn": "issued"},
            BUCKET: {
                "arn": f"arn:aws:s3:::{args.name}",
                "bucketRegionalDomainName": f"{args.name}.s3.{region}.amazonaws.com",
            },
            "aws:apigatewayv2/api:Api": {"executionArn": "arn:aws:execute-api:eu-central-1:123456789012:api"},
            "aws:apigatewayv2/stage:Stage": {"invokeUrl": f"https://api.execute-api.{region}.amazonaws.com/"},
            "aws:cloudfront/distribution:Distribution": {"domainName": CLOUDFRONT.removeprefix("https://")},
            "aws:cognito/userPool:UserPool": {"endpoint": f"cognito-idp.{region}.amazonaws.com/pool"},
            "aws:dynamodb/table:Table": {"streamArn": f"{TABLE}/stream/now"},
            "tls:index/privateKey:PrivateKey": {"publicKeyPem": PUBLIC_PEM, "privateKeyPem": "the private half"},
        }
        defaults = {"arn": f"arn:aws:{args.typ}:{args.name}", "name": args.name}
        return f"{args.name}-id", defaults | args.inputs | computed.get(args.typ, {})


class Monitor(mocks.MockMonitor):
    def __init__(self):
        super().__init__(Aws())
        self.stack = Stack([], {})

    def RegisterResource(self, request):  # noqa: N802
        if request.custom:
            inputs = rpc.deserialize_properties(request.object)
            self.stack.resources.append(Resource(request.type, request.name, inputs, request.protect))
        return super().RegisterResource(request)

    def RegisterResourceOutputs(self, request):  # noqa: N802
        self.stack.outputs.update(rpc.deserialize_properties(request.outputs))
        return super().RegisterResourceOutputs(request)


@cache
def build(stack="test", **config) -> Stack:
    for module in MODULES:
        sys.modules.pop(module, None)
    monitor = Monitor()
    runtime.set_all_config({f"fairbuddy:{key}": value for key, value in config.items()})

    def main() -> None:
        runpy.run_path(str(INFRASTRUCTURE / "__main__.py"))

    async def program():
        mocks.set_mocks(monitor.mocks, project="fairbuddy", stack=stack, monitor=monitor)
        ROOT.set(None)  # set_mocks makes a root of its own, and there may only be one
        await run_in_stack(main)

    try:
        asyncio.run(program())
    finally:
        runtime.set_all_config({})
    return monitor.stack


def kind(resource: Resource) -> str:
    return f"{BUCKET}/{resource.name.rpartition('-')[2]}" if resource.type == BUCKET else resource.type


def rights(stack: Stack, name: str) -> dict[tuple[str, str], list[dict]]:
    """Return what a role may do to what, and under which conditions."""
    allowed: dict[tuple[str, str], list[dict]] = {}
    for statement in statements(stack, "aws:iam/rolePolicy:RolePolicy", name):
        assert statement["Effect"] == "Allow"
        actions, resources = statement["Action"], statement["Resource"]
        for action in [actions] if isinstance(actions, str) else actions:
            for resource in [resources] if isinstance(resources, str) else resources:
                allowed.setdefault((action, resource), []).append(statement.get("Condition", {}))
    return allowed


def statements(stack: Stack, type_: str, name: str) -> list[dict]:
    return json.loads(stack.one(type_, name).inputs["policy"])["Statement"]


UNLIMITED = {"plain": {}, "everything": EVERYTHING, "protected": {**EVERYTHING, "protect": "true"}}


@pytest.fixture(params=UNLIMITED.values(), ids=[*UNLIMITED])
def unlimited(request):
    """Return a stack in which everybody can sign up."""
    return build(**request.param)


@pytest.fixture(params=[*UNLIMITED.values(), LIMITED], ids=[*UNLIMITED, "limited"])
def stack(request):
    return build(**request.param)


@pytest.fixture
def limited():
    return build(**LIMITED)


# Protection


def test_every_resource_type_is_classified():
    kinds = {kind(resource) for resource in build(**AT_CLOUDFLARE, freePlan="true").resources}

    assert kinds == STATEFUL | STATELESS


@pytest.mark.parametrize("protect", [False, True])
def test_only_stateful_resources_are_protected(protect):
    stack = build(**EVERYTHING, protect=str(protect).lower())

    assert {kind(resource) for resource in stack.resources if resource.protect} == (STATEFUL if protect else set())
    assert stack.one("aws:dynamodb/table:Table").inputs["deletionProtectionEnabled"] is protect
    assert stack.one("aws:cognito/userPool:UserPool").inputs["deletionProtection"] == (
        "ACTIVE" if protect else "INACTIVE"
    )
    assert stack.one(BUCKET, "-images").inputs["forceDestroy"] is not protect
    assert stack.one(BUCKET, "-site").inputs["forceDestroy"] is True


def test_data_can_always_be_restored(stack):
    assert stack.one("aws:dynamodb/table:Table").inputs["pointInTimeRecovery"] == {"enabled": True}
    versioning = stack.one("aws:s3/bucketVersioning:BucketVersioning", "-images").inputs
    assert versioning["versioningConfiguration"] == {"status": "Enabled"}


# Several stacks in one account


def test_all_names_come_from_the_stack_name(limited):
    assert all(resource.name.startswith("fairbuddy-test") for resource in limited.resources)
    explicit = {resource.inputs["name"] for resource in limited.resources if "name" in resource.inputs}
    assert explicit - {"$default"} == {
        "/aws/lambda/fairbuddy-test-api",
        "/aws/lambda/fairbuddy-test-gate",
        "/aws/lambda/fairbuddy-test-notify",
        "/aws/vendedlogs/fairbuddy-test-access",
    }


@pytest.mark.parametrize("name", ["Dev", "my_stack", "-dev", "x" * 31])
def test_stack_names_that_no_bucket_can_carry_are_refused(name):
    with pytest.raises(ValueError, match="bucket names"):
        build(stack=name)


# Sign-in


def test_user_pool_signs_in_by_email_in_any_case(stack):
    pool = stack.one("aws:cognito/userPool:UserPool").inputs

    assert pool["userPoolTier"] == "ESSENTIALS"
    assert pool["usernameAttributes"] == pool["autoVerifiedAttributes"] == ["email"]
    assert pool["usernameConfiguration"] == {"caseSensitive": False}
    assert pool["userAttributeUpdateSettings"] == {"attributesRequireVerificationBeforeUpdates": ["email"]}


def test_a_password_needs_length_and_nothing_else(stack):
    policy = stack.one("aws:cognito/userPool:UserPool").inputs["passwordPolicy"]

    assert policy["minimumLength"] == 12  # noqa: PLR2004
    assert not any(value for rule, value in policy.items() if rule.startswith("require"))


def test_the_code_mail_is_bilingual_and_names_the_code_once(stack):
    mail = stack.one("aws:cognito/userPool:UserPool").inputs["verificationMessageTemplate"]

    assert mail["defaultEmailOption"] == "CONFIRM_WITH_CODE"
    assert mail["emailSubject"] == "Your FairBuddy code / Dein FairBuddy-Code"
    assert mail["emailMessage"].count("{####}") == 1
    assert "Enter it" in mail["emailMessage"]
    assert "Gib ihn" in mail["emailMessage"]


def test_client_is_public_and_rotates_its_refresh_token(stack):
    client = stack.one("aws:cognito/userPoolClient:UserPoolClient").inputs

    assert client["generateSecret"] is False
    assert client["explicitAuthFlows"] == ["ALLOW_USER_AUTH", "ALLOW_USER_PASSWORD_AUTH"]
    assert client["refreshTokenRotation"] == {"feature": "ENABLED", "retryGracePeriodSeconds": 30}
    assert client["enableTokenRevocation"] is True
    assert client["preventUserExistenceErrors"] == "ENABLED"
    assert (client["accessTokenValidity"], client["idTokenValidity"], client["refreshTokenValidity"]) == (30, 30, 90)
    assert client["tokenValidityUnits"] == {"accessToken": "minutes", "idToken": "minutes", "refreshToken": "days"}
    assert client["readAttributes"] == ["email", "email_verified"]
    assert client["writeAttributes"] == ["email"]
    assert not any("oauth" in key.lower() or "Url" in key for key in client)


def test_a_passkey_counts_as_two_factors_and_a_password_still_works(stack):
    pool = stack.one("aws:cognito/userPool:UserPool").inputs

    assert pool["signInPolicy"] == {"allowedFirstAuthFactors": ["PASSWORD", "WEB_AUTHN"]}
    assert pool["webAuthnConfiguration"]["userVerification"] == "required"
    assert "mfaConfiguration" not in pool


@pytest.mark.parametrize(
    ("config", "domain"),
    [
        ({}, "nobuddy.org"),
        ({"siteUrl": "https://ada.example.com:8443/FairBuddy"}, "ada.example.com"),
        ({"siteUrl": "https://ada.example.com/FairBuddy", "passkeyDomain": "example.com"}, "example.com"),
    ],
)
def test_passkeys_belong_to_the_host_of_the_site_or_to_the_setting(config, domain):
    stack = build(**config)

    configured = stack.one("aws:cognito/userPool:UserPool").inputs["webAuthnConfiguration"]
    assert configured["relyingPartyId"] == stack.outputs["passkey_domain"] == domain


def test_ses_is_used_only_when_both_settings_are_there():
    arn = "arn:aws:ses:eu-central-1:123456789012:identity/example.com"
    sender = "FairBuddy <hello@example.com>"

    assert "emailConfiguration" not in build().one("aws:cognito/userPool:UserPool").inputs
    ses = build(emailIdentityArn=arn, emailFrom=sender).one("aws:cognito/userPool:UserPool").inputs
    assert ses["emailConfiguration"] == {
        "emailSendingAccount": "DEVELOPER",
        "sourceArn": arn,
        "fromEmailAddress": sender,
    }
    with pytest.raises(ValueError, match="both"):
        build(emailFrom=sender)


# API


ALWAYS_PUBLIC = ["GET /public/invites/{code}", "GET /public/access"]
PUBLIC_WITH_A_LIMIT = ["POST /public/access", "GET /public/access/{code}", "POST /public/access/{code}"]


@pytest.mark.parametrize(
    ("config", "public"),
    [({}, ALWAYS_PUBLIC), (EVERYTHING, ALWAYS_PUBLIC), (LIMITED, ALWAYS_PUBLIC + PUBLIC_WITH_A_LIMIT)],
    ids=["plain", "everything", "limited"],
)
def test_only_these_routes_work_without_a_token_and_slowly(config, public):
    stack = build(**config)
    routes = {route.inputs["routeKey"]: route.inputs for route in stack.all("aws:apigatewayv2/route:Route")}

    assert set(routes) == {f"{method} /{{proxy+}}" for method in ("GET", "POST", "PUT", "PATCH", "DELETE")} | {*public}
    assert {key for key, route in routes.items() if route["authorizationType"] == "NONE"} == {*public}
    stage = stack.one("aws:apigatewayv2/stage:Stage").inputs
    assert stage["defaultRouteSettings"] == {"throttlingRateLimit": 50, "throttlingBurstLimit": 100}
    assert stage["routeSettings"] == [
        {"routeKey": key, "throttlingRateLimit": 5, "throttlingBurstLimit": 10} for key in public
    ]
    for route in (routes[key] for key in routes.keys() - public):
        assert route["authorizationType"] == "JWT"
        assert route["authorizerId"] == "fairbuddy-test-cognito-id"
        assert route["authorizationScopes"] == ["aws.cognito.signin.user.admin"]


def test_authorizer_trusts_only_our_pool_and_client(stack):
    authorizer = stack.one("aws:apigatewayv2/authorizer:Authorizer").inputs

    assert authorizer["authorizerType"] == "JWT"
    assert authorizer["jwtConfiguration"] == {
        "issuer": "https://cognito-idp.eu-central-1.amazonaws.com/pool",
        "audiences": ["fairbuddy-test-web-id"],
    }


def test_the_access_log_names_the_account_but_no_path_and_no_address(stack):
    settings = stack.one("aws:apigatewayv2/stage:Stage").inputs["accessLogSettings"]

    assert settings["destinationArn"] == "arn:aws:aws:cloudwatch/logGroup:LogGroup:fairbuddy-test-access"
    assert json.loads(settings["format"]) == {
        "id": "$context.requestId",
        "account": "$context.authorizer.claims.sub",
        "route": "$context.routeKey",
        "status": "$context.status",
        "ms": "$context.responseLatency",
        "bytes": "$context.responseLength",
    }


def test_logs_are_kept_for_two_weeks(stack):
    groups = stack.all("aws:cloudwatch/logGroup:LogGroup")

    assert {group.inputs["retentionInDays"] for group in groups} == {14}


# Table


def test_the_table_and_its_index_have_a_limit(stack):
    table = stack.one("aws:dynamodb/table:Table").inputs
    limit = {"maxReadRequestUnits": 3000, "maxWriteRequestUnits": 1000}

    assert table["billingMode"] == "PAY_PER_REQUEST"
    assert table["onDemandThroughput"] == limit
    assert [(index["name"], index["onDemandThroughput"]) for index in table["globalSecondaryIndexes"]] == [
        ("gsi1", limit),
    ]


@pytest.mark.parametrize(
    ("config", "expected"),
    [
        ({}, [SITE, LOCALHOST]),
        ({**ALARMS, "protect": "true"}, [SITE]),
        ({"siteUrl": "https://ada.example.com/FairBuddy"}, ["https://ada.example.com", LOCALHOST]),
        ({"hostSite": "true"}, [SITE, LOCALHOST, CLOUDFRONT]),
        ({**EVERYTHING, "protect": "true"}, [SITE, CLOUDFRONT]),
    ],
)
def test_the_api_and_the_images_accept_exactly_the_site_origins(config, expected):
    stack = build(**config)

    cors = stack.one("aws:apigatewayv2/api:Api").inputs["corsConfiguration"]
    assert cors["allowOrigins"] == expected
    assert cors["allowMethods"] == ["GET", "POST", "PUT", "PATCH", "DELETE"]
    assert cors["allowHeaders"] == ["authorization", "content-type"]
    assert cors["exposeHeaders"] == ["retry-after"]
    assert cors["maxAge"] == 7200  # noqa: PLR2004
    (images,) = stack.one("aws:s3/bucketCorsConfiguration:BucketCorsConfiguration").inputs["corsRules"]
    assert images == {"allowedOrigins": expected, "allowedMethods": ["GET", "POST"], "maxAgeSeconds": 3600}


# Lambda and its rights


def test_function(unlimited):
    function = unlimited.one("aws:lambda/function:Function", "-lambda").inputs

    assert function["runtime"] == "python3.14"
    assert function["architectures"] == ["arm64"]
    assert function["handler"] == "fairbuddy_api.main.lambda_handler"
    assert (function["memorySize"], function["timeout"]) == (1024, 10)
    assert function["environment"]["variables"] == {
        "TABLE_NAME": "fairbuddy-test",
        "IMAGES_BUCKET": "fairbuddy-test-images-id",
        "AUTH_URL": "https://cognito-idp.eu-central-1.amazonaws.com",
        "PUSH_PUBLIC_KEY": POINT,
    }


def test_the_role_may_do_exactly_this(unlimited):
    images = "arn:aws:s3:::fairbuddy-test-images"
    logs = "arn:aws:aws:cloudwatch/logGroup:LogGroup:fairbuddy-test-lambda:*"
    item_actions = "GetItem PutItem UpdateItem DeleteItem Query BatchGetItem BatchWriteItem ConditionCheckItem"

    assert set(rights(unlimited, "-lambda")) == {
        ("logs:CreateLogStream", logs),
        ("logs:PutLogEvents", logs),
        *((f"dynamodb:{action}", TABLE) for action in item_actions.split()),
        ("dynamodb:Query", f"{TABLE}/index/gsi1"),
        *(
            (f"s3:{action}Object", f"{images}/{prefix}/*")
            for action in ("Put", "Get", "Delete")
            for prefix in ("pending", "images")
        ),
        ("s3:ListBucket", images),
    }


def test_github_can_only_make_roles_that_stay_within_the_boundary():
    boundary = "arn:aws:iam::123456789012:policy/fairbuddy-test-boundary"

    roles = build(boundary="true", **LIMITED).all("aws:iam/role:Role")

    assert roles
    assert {role.inputs.get("permissionsBoundary") for role in roles} == {boundary}
    assert {role.inputs.get("permissionsBoundary") for role in build().all("aws:iam/role:Role")} == {None}


def github_policy(name: str) -> list[dict]:
    text = (INFRASTRUCTURE / f"github/{name}.json").read_text()
    for placeholder, value in {"stack": "test", "account": "123456789012", "region": "eu-central-1"}.items():
        text = text.replace(f"{{{placeholder}}}", value)
    return json.loads(text)["Statement"]


def as_set(value: str | list[str]) -> set[str]:
    return {value} if isinstance(value, str) else set(value)


def test_the_boundary_allows_what_the_roles_need(stack):
    limits = [
        (action, statement["Sid"]) for statement in github_policy("boundary") for action in as_set(statement["Action"])
    ]

    kinds = {"logGroup": "Logs", ":s3:": "Images", "dynamodb": "Table", "userPool": "Accounts", "sns": "MailToTheOwner"}

    def service(resource: str) -> str:
        (sid,) = (sid for part, sid in kinds.items() if part in resource)
        return sid

    needed = {
        (action, service(resource))
        for policy in stack.all("aws:iam/rolePolicy:RolePolicy")
        for statement in statements(stack, policy.type, policy.name)
        for action in as_set(statement["Action"])
        for resource in as_set(statement["Resource"])
    }

    assert {need for need in needed if not any(fnmatch(need[0], a) and need[1] == sid for a, sid in limits)} == set()


DATA = {
    "dynamodb:DescribeTable",
    "dynamodb:DescribeTimeToLive",
    "dynamodb:DescribeContinuousBackups",
    "dynamodb:ListTagsOfResource",
    "cognito-idp:DescribeUserPool",
    "cognito-idp:DescribeUserPoolClient",
    "cognito-idp:GetUserPoolMfaConfig",
    "cognito-idp:ListTagsForResource",
}
SETTINGS = {
    "dynamodb:UpdateTable",
    "dynamodb:UpdateTimeToLive",
    "cognito-idp:SetUserPoolMfaConfig",
    "cognito-idp:UpdateUserPool",
    "cognito-idp:UpdateUserPoolClient",
    "s3:PutBucketCORS",
}
WITHOUT_NAMES = {
    "cloudfront:CreateFunction",
    "cloudfront:ListTagsForResource",
    "lambda:GetEventSourceMapping",
    "lambda:ListEventSourceMappings",
    "lambda:ListTags",
    "logs:DescribeLogGroups",
    "logs:CreateLogDelivery",
    "logs:GetLogDelivery",
    "logs:UpdateLogDelivery",
    "logs:DeleteLogDelivery",
    "logs:ListLogDeliveries",
    "logs:PutResourcePolicy",
    "logs:DescribeResourcePolicies",
    "pricingplanmanager:CancelSubscription",
    "pricingplanmanager:CreateSubscription",
    "pricingplanmanager:GetSubscription",
    "pricingplanmanager:ListSubscriptions",
    # What AWS looks at before it allows a plan.
    "cloudwatch:GetMetricData",
    "freetier:GetAccountPlanState",
    "shield:ListProtections",
    # AWS decides about these two without looking at the topic.
    "sns:GetSubscriptionAttributes",
    "sns:Unsubscribe",
}
BUCKETS = {"s3:ListBucket", "s3:ListTagsForResource", "s3:Get*Configuration", "s3:GetBucket*"}


def test_github_changes_settings_of_what_holds_data_but_neither_reads_nor_deletes_it():
    images = "arn:aws:s3:::fairbuddy-test-images-1"
    allowed = {
        action
        for statement in github_policy("deploy")
        for action in as_set(statement["Action"])
        for resource in as_set(statement["Resource"])
        if action.startswith(("dynamodb:", "cognito-idp:", "*"))
        or (action.startswith("s3:") and any(fnmatch(name, resource) for name in (images, f"{images}/photo")))
    }

    assert allowed == DATA | SETTINGS | BUCKETS


def test_github_reaches_only_this_stack():
    region = "eu-central-1:123456789012"
    pools, tables = (
        f"arn:aws:cognito-idp:{region}:userpool/{{pool}}",
        f"arn:aws:dynamodb:{region}:table/fairbuddy-test-*",
    )
    state = "arn:aws:s3:::{state}"
    granted = [
        (action, resource, json.dumps(statement.get("Condition")))
        for statement in github_policy("deploy")
        for action in as_set(statement["Action"])
        for resource in as_set(statement["Resource"])
    ]

    assert {r for a, r, _ in granted if a.startswith("dynamodb:")} == {tables}
    assert {r for a, r, _ in granted if a.startswith("cognito-idp:")} == {pools}
    assert {a for a, r, _ in granted if r.startswith(state)} == {
        "s3:ListBucket",
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
    }
    # Nothing that can be named stands here, except for what the two conditions narrow down.
    function = json.dumps({"ArnLike": {"lambda:FunctionArn": f"arn:aws:lambda:{region}:function:fairbuddy-test-*"}})
    dns = json.dumps({"StringEquals": {"acm:ValidationMethod": "DNS", "aws:RequestedRegion": "us-east-1"}})
    assert {(a, c) for a, r, c in granted if r == "*"} == {
        ("acm:RequestCertificate", dns),
        *((f"lambda:{verb}EventSourceMapping", function) for verb in ("Create", "Update", "Delete")),
        *((action, "null") for action in WITHOUT_NAMES),
    }


def test_github_cannot_widen_its_own_rights():
    iam = [s for s in github_policy("deploy") if any(a.startswith(("iam:", "*")) for a in as_set(s["Action"]))]
    roles = "arn:aws:iam::123456789012:role/fairbuddy-test-*"
    boundary = "arn:aws:iam::123456789012:policy/fairbuddy-test-boundary"
    rights = {
        (action, json.dumps(statement.get("Condition"))) for statement in iam for action in as_set(statement["Action"])
    }
    within = json.dumps({"StringEquals": {"iam:PermissionsBoundary": boundary}})
    for_lambda = json.dumps({"StringEquals": {"iam:PassedToService": "lambda.amazonaws.com"}})
    harmless = [
        "GetRole",
        "GetRolePolicy",
        "ListRolePolicies",
        "ListAttachedRolePolicies",
        "ListInstanceProfilesForRole",
        "ListRoleTags",
        "TagRole",
        "UntagRole",
        "UpdateRole",
        "DeleteRole",
    ]
    limited = ["CreateRole", "PutRolePolicy", "DeleteRolePolicy", "PutRolePermissionsBoundary"]

    assert {resource for statement in iam for resource in as_set(statement["Resource"])} == {roles}
    assert rights == (
        {(f"iam:{name}", "null") for name in harmless}
        | {(f"iam:{name}", within) for name in limited}
        | {("iam:PassRole", for_lambda)}
    )


def test_github_changes_the_function_but_never_calls_it():
    actions = {
        action for s in github_policy("deploy") for action in as_set(s["Action"]) if action.startswith("lambda:")
    }

    assert "lambda:UpdateFunctionCode" in actions
    assert not [action for action in actions if "*" in action or "Invoke" in action or "Url" in action]


def test_only_the_main_branch_of_one_repository_becomes_the_deployer():
    [statement] = github_policy("trust")
    claims = {key.rpartition(":")[2]: value for key, value in statement["Condition"]["StringEquals"].items()}

    assert set(statement["Condition"]) == {"StringEquals"}
    assert claims["aud"] == "sts.amazonaws.com"
    assert claims["repository_id"] == "{repository-id}"
    assert all(subject.endswith(":ref:refs/heads/main") and "*" not in subject for subject in claims["sub"])


def test_no_policy_opens_anything_to_everybody(stack):
    """What scanners for Terraform look for. None of them reads Pulumi in Python."""
    policies = [
        json.loads(resource.inputs[key])
        for resource in stack.resources
        for key in ("policy", "assumeRolePolicy")
        if key in resource.inputs
    ]
    allowed = [s for policy in policies for s in policy["Statement"] if s["Effect"] == "Allow"]

    assert len(policies) >= 5  # noqa: PLR2004
    for statement in allowed:
        assert set(statement) <= {"Sid", "Effect", "Principal", "Action", "Resource", "Condition"}
        assert statement.get("Principal", {"Service": ""}).keys() == {"Service"}
        for key in ("Action", "Resource"):
            values = statement.get(key, [])
            for value in [values] if isinstance(values, str) else values:
                assert not re.fullmatch(r"[\w-]*:?\*", value), statement
    assert not [resource for resource in stack.resources if "olicyAttachment" in resource.type]
    assert not [resource for resource in stack.resources if "managedPolicyArns" in resource.inputs]


def test_the_sweep_runs_every_five_minutes(stack):
    rule = stack.one("aws:cloudwatch/eventRule:EventRule").inputs
    target = stack.one("aws:cloudwatch/eventTarget:EventTarget").inputs

    assert rule["scheduleExpression"] == "rate(5 minutes)"
    assert json.loads(target["input"]) == {"job": "sweep"}


def test_only_our_api_and_our_rule_may_invoke_the_function(unlimited):
    permissions = {
        p.inputs["principal"]: p.inputs["sourceArn"] for p in unlimited.all("aws:lambda/permission:Permission")
    }

    assert permissions == {
        "apigateway.amazonaws.com": "arn:aws:execute-api:eu-central-1:123456789012:api/*/*",
        "events.amazonaws.com": "arn:aws:aws:cloudwatch/eventRule:EventRule:fairbuddy-test-sweep",
    }


# Push messages


def test_the_stream_carries_keys_and_no_data(stack):
    table = stack.one("aws:dynamodb/table:Table").inputs

    assert (table["streamEnabled"], table["streamViewType"]) == (True, "KEYS_ONLY")


def test_devices_end_by_themselves(stack):
    assert stack.one("aws:dynamodb/table:Table").inputs["ttl"] == {"attributeName": "until", "enabled": True}


@pytest.mark.parametrize(
    ("config", "site"),
    [
        ({}, "https://nobuddy.org/FairBuddy"),
        ({"siteUrl": "https://ada.example.com/FairBuddy/"}, "https://ada.example.com/FairBuddy"),
        ({"siteUrl": "https://ada.example.com/FairBuddy", "hostSite": "true"}, CLOUDFRONT),
    ],
)
def test_the_function_that_notifies(config, site):
    stack = build(**config)
    function = stack.one("aws:lambda/function:Function", "-notify").inputs

    assert function["runtime"] == "python3.14"
    assert function["architectures"] == ["arm64"]
    assert function["handler"] == "fairbuddy_api.notify.lambda_handler"
    assert (function["memorySize"], function["timeout"]) == (512, 20)
    assert function["role"] == "arn:aws:aws:iam/role:Role:fairbuddy-test-notify"
    assert function["loggingConfig"] == {"logFormat": "Text", "logGroup": "/aws/lambda/fairbuddy-test-notify"}
    assert rpc.unwrap_rpc_secret(function["environment"])["variables"] == {
        "TABLE_NAME": "fairbuddy-test",
        "SITE_URL": site,
        "PUSH_KEY": "the private half",
    }


def test_the_key_pair_fits_browsers_and_its_private_half_stays_secret(stack):
    key = stack.one("tls:index/privateKey:PrivateKey").inputs

    assert key == {"algorithm": "ECDSA", "ecdsaCurve": "P256"}
    assert rpc.is_rpc_secret(stack.one("aws:lambda/function:Function", "-notify").inputs["environment"])
    assert stack.outputs["push_key"] == POINT


def test_only_new_activity_wakes_it_and_a_bad_record_does_not_stop_it(stack):
    mapping = {**stack.one("aws:lambda/eventSourceMapping:EventSourceMapping").inputs}

    assert mapping.pop("functionName") == "arn:aws:aws:lambda/function:Function:fairbuddy-test-notify"
    (wanted,) = mapping.pop("filterCriteria")["filters"]
    assert json.loads(wanted["pattern"]) == {"dynamodb": {"Keys": {"sk": {"S": [{"prefix": "ACT#"}]}}}}
    assert mapping == {
        "eventSourceArn": f"{TABLE}/stream/now",
        "startingPosition": "LATEST",
        "batchSize": 100,
        "maximumBatchingWindowInSeconds": 20,
        "parallelizationFactor": 1,
        "maximumRecordAgeInSeconds": 3600,
        "maximumRetryAttempts": 2,
        "bisectBatchOnFunctionError": True,
    }


def test_the_role_that_notifies_sees_no_payment_details_and_changes_only_devices(stack):
    logs = "arn:aws:aws:cloudwatch/logGroup:LogGroup:fairbuddy-test-notify:*"

    assert rights(stack, "-notify") == {
        ("logs:CreateLogStream", logs): [{}],
        ("logs:PutLogEvents", logs): [{}],
        ("dynamodb:DescribeStream", f"{TABLE}/stream/now"): [{}],
        ("dynamodb:GetRecords", f"{TABLE}/stream/now"): [{}],
        ("dynamodb:GetShardIterator", f"{TABLE}/stream/now"): [{}],
        ("dynamodb:ListStreams", f"{TABLE}/stream/*"): [{}],
        ("dynamodb:BatchGetItem", TABLE): [
            {"ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["GROUP#*"]}},
            {
                "ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["USER#*"]},
                "ForAllValues:StringEquals": {"dynamodb:Attributes": ["pk", "sk", "seen", "archived", "muted"]},
                "StringEquals": {"dynamodb:Select": "SPECIFIC_ATTRIBUTES"},
            },
        ],
        ("dynamodb:Query", TABLE): [{"ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["PUSH#*"]}}],
        ("dynamodb:DeleteItem", TABLE): [{"ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["PUSH#*"]}}],
    }


# Buckets


def test_every_bucket_is_private_encrypted_and_https_only(stack):
    for bucket in stack.all(BUCKET):
        for type_ in (
            "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
            "aws:s3/bucketServerSideEncryptionConfiguration:BucketServerSideEncryptionConfiguration",
            "aws:s3/bucketPolicy:BucketPolicy",
        ):
            assert stack.one(type_, bucket.name).inputs["bucket"] == f"{bucket.name}-id"
        access = stack.one("aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock", bucket.name).inputs
        assert [value for key, value in access.items() if key != "bucket"] == [True] * 4
        deny = statements(stack, "aws:s3/bucketPolicy:BucketPolicy", bucket.name)[0]
        arn = f"arn:aws:s3:::{bucket.name}"
        assert (deny["Effect"], deny["Principal"], deny["Action"]) == ("Deny", "*", "s3:*")
        assert deny["Resource"] == [arn, f"{arn}/*"]
        assert deny["Condition"] == {"Bool": {"aws:SecureTransport": "false"}}


def test_abandoned_uploads_and_old_versions_expire(stack):
    rules = stack.one("aws:s3/bucketLifecycleConfiguration:BucketLifecycleConfiguration").inputs["rules"]

    assert all(rule["status"] == "Enabled" for rule in rules)
    uploads, faces, versions = rules
    assert (uploads["filter"], uploads["expiration"]) == ({"prefix": "pending/"}, {"days": 1})
    assert uploads["noncurrentVersionExpiration"] == {"noncurrentDays": 1}
    assert faces["filter"] == {"prefix": "images/face-"}
    assert faces["noncurrentVersionExpiration"] == {"noncurrentDays": 1}
    assert versions["filter"] == {"prefix": ""}
    assert versions["expiration"] == {"expiredObjectDeleteMarker": True}
    assert versions["noncurrentVersionExpiration"] == {"noncurrentDays": 30}


# A limit for the accounts


def test_a_limit_takes_no_resource_away():
    """Pulumi would delete it and make another one: above all the pool."""
    before, after = (
        {(resource.type, resource.name) for resource in build(**config).resources} for config in (EVERYTHING, LIMITED)
    )

    assert before < after


def test_the_topic_keeps_its_name_whatever_module_makes_it(limited):
    """AWS would send nothing before the owner has confirmed the address of a new one."""
    topic = limited.one("aws:sns/topic:Topic")
    subscription = limited.one("aws:sns/topicSubscription:TopicSubscription")

    assert (topic.name, topic.inputs) == ("fairbuddy-test-alarms", {})
    assert subscription.name == "fairbuddy-test-alarms"
    assert (subscription.inputs["topic"], subscription.inputs["protocol"]) == (TOPIC, "email")
    assert rpc.unwrap_rpc_secret(subscription.inputs["endpoint"]) == ALARMS["alertEmail"]


def test_cognito_asks_the_gate_before_each_sign_up(limited):
    pool = limited.one("aws:cognito/userPool:UserPool").inputs
    gate = limited.one("aws:lambda/function:Function", "-gate").inputs

    assert pool["lambdaConfig"] == {"preSignUp": "arn:aws:aws:lambda/function:Function:fairbuddy-test-gate"}
    assert gate["runtime"] == "python3.14"
    assert gate["architectures"] == ["arm64"]
    assert gate["handler"] == "fairbuddy_api.gate.lambda_handler"
    # Cognito waits no longer than that.
    assert (gate["memorySize"], gate["timeout"]) == (1024, 5)
    assert gate["role"] == "arn:aws:aws:iam/role:Role:fairbuddy-test-gate"
    assert gate["loggingConfig"] == {"logFormat": "Text", "logGroup": "/aws/lambda/fairbuddy-test-gate"}
    assert gate["environment"]["variables"] == {
        "TABLE_NAME": "fairbuddy-test",
        "ACCOUNT_LIMIT": "100",
        "TOPIC_ARN": TOPIC,
    }


def test_only_our_pool_may_ask_the_gate(limited):
    permission = limited.one("aws:lambda/permission:Permission", "-gate").inputs

    assert permission == {
        "action": "lambda:InvokeFunction",
        "function": "fairbuddy-test-gate",
        "principal": "cognito-idp.amazonaws.com",
        "sourceArn": POOL,
    }


def test_the_gate_reads_invitations_counts_accounts_and_writes_to_the_owner(limited):
    logs = "arn:aws:aws:cloudwatch/logGroup:LogGroup:fairbuddy-test-gate:*"

    def only(start: str) -> list[dict]:
        return [{"ForAllValues:StringLike": {"dynamodb:LeadingKeys": [f"{start}#*"]}}]

    assert rights(limited, "-gate") == {
        ("logs:CreateLogStream", logs): [{}],
        ("logs:PutLogEvents", logs): [{}],
        ("dynamodb:GetItem", TABLE): only("INVITE"),
        ("dynamodb:BatchGetItem", TABLE): only("GROUP"),
        ("dynamodb:PutItem", TABLE): only("ACCESS"),
        ("cognito-idp:DescribeUserPool", POOL): [{}],
        ("sns:Publish", TOPIC): [{}],
    }


def test_with_a_limit_the_api_lets_people_in_and_writes_to_the_owner(limited):
    unlimited = build(**EVERYTHING)
    name = "aws:lambda/function:Function"
    before, after = (s.one(name, "-lambda").inputs["environment"]["variables"] for s in (unlimited, limited))

    assert after == before | {
        "ACCOUNT_LIMIT": "100",
        "TOPIC_ARN": TOPIC,
        "USER_POOL_ID": "fairbuddy-test-id",
        "SITE_URL": CLOUDFRONT,
    }
    assert rights(limited, "-lambda") == rights(unlimited, "-lambda") | {
        ("cognito-idp:AdminCreateUser", POOL): [{}],
        ("cognito-idp:DescribeUserPool", POOL): [{}],
        ("sns:Publish", TOPIC): [{}],
    }


@pytest.mark.parametrize("name", ["lambda", "gate"])
def test_a_function_gets_every_variable_that_its_code_reads(limited, name):
    function = limited.one("aws:lambda/function:Function", f"-{name}").inputs
    variables = function["environment"]["variables"]
    script = f"""
import pathlib, re, sys, {function["handler"].rpartition(".")[0]}
files = [module.__file__ for name, module in sys.modules.items() if name.startswith("fairbuddy_api.")]
print(*(name for file in files for name in re.findall(r'environ\\["(\\w+)"\\]', pathlib.Path(file).read_text())))
"""

    done = subprocess.run(  # noqa: S603
        [sys.executable, "-c", script],
        env={**variables, "AWS_DEFAULT_REGION": "eu-central-1"},
        capture_output=True,
        text=True,
        check=True,
    )

    assert {"TABLE_NAME", "ACCOUNT_LIMIT"} <= set(done.stdout.split()) <= set(variables)


def test_whoever_is_let_in_gets_a_start_password_for_as_long_as_a_request_waits():
    pool = build(**LIMITED, domain="fair.example.com").one("aws:cognito/userPool:UserPool").inputs
    mail = pool["adminCreateUserConfig"]["inviteMessageTemplate"]

    # Whoever has an invitation still signs up without the owner.
    assert pool["adminCreateUserConfig"]["allowAdminCreateUserOnly"] is False
    assert pool["passwordPolicy"]["temporaryPasswordValidityDays"] == 30  # noqa: PLR2004
    assert mail["emailSubject"] == "Welcome to FairBuddy / Willkommen bei FairBuddy"
    # Without one of the two Cognito sends a text of its own, or nothing.
    assert mail["emailMessage"].count("{username}") == mail["emailMessage"].count("{####}") == 1
    assert '<a href="https://fair.example.com/login/">https://fair.example.com/login/</a>' in mail["emailMessage"]
    assert "for 30 days" in mail["emailMessage"]
    assert "30 Tage" in mail["emailMessage"]


def test_cognito_accepts_the_mail_with_the_start_password(limited):
    """The provider sends what is missing as an empty text, so everything has to be there and have the right length."""
    mail = limited.one("aws:cognito/userPool:UserPool").inputs["adminCreateUserConfig"]["inviteMessageTemplate"]
    shape = Session().get_service_model("cognito-idp").shape_for("MessageTemplateType")
    ours = {"SMSMessage": "smsMessage", "EmailMessage": "emailMessage", "EmailSubject": "emailSubject"}

    assert set(shape.members) == set(ours)
    for name, limits in shape.members.items():
        assert limits.metadata["min"] <= len(mail.get(ours[name], "")) <= limits.metadata["max"], name
    assert "{username}" in mail["smsMessage"]
    assert "{####}" in mail["smsMessage"]


def test_without_a_limit_everybody_can_sign_up(unlimited):
    pool = unlimited.one("aws:cognito/userPool:UserPool").inputs

    assert not {"lambdaConfig", "adminCreateUserConfig"} & set(pool)
    assert pool["passwordPolicy"]["temporaryPasswordValidityDays"] == 7  # noqa: PLR2004
    assert not [resource for resource in unlimited.resources if "gate" in resource.name]


@pytest.mark.parametrize("limit", ["0", "-1"])
def test_a_limit_lets_at_least_one_person_in(limit):
    with pytest.raises(ValueError, match="at least 1"):
        build(**ALARMS, maxAccounts=limit)


def test_the_gate_counts_as_broken_only_when_it_did_not_mean_to_refuse(limited):
    """Whoever it refuses gets an exception, too, so the metric Errors says nothing."""
    alarm = limited.one("aws:cloudwatch/metricAlarm:MetricAlarm", "-gate-errors").inputs
    filters = [f.inputs for f in limited.all("aws:cloudwatch/logMetricFilter:LogMetricFilter") if "gate" in f.name]

    assert (alarm["namespace"], alarm["metricName"]) == ("fairbuddy-test", "GateFailures")
    assert (alarm["threshold"], alarm["alarmActions"]) == (1, [TOPIC])
    assert {f["pattern"] for f in filters} == {'ERROR -"ACCESS_INVITE" -"ACCESS_FULL"', '"Task timed out"'}
    for f in filters:
        assert f["logGroupName"] == "/aws/lambda/fairbuddy-test-gate"
        assert f["metricTransformation"] == {"namespace": "fairbuddy-test", "name": "GateFailures", "value": "1"}


def test_a_flood_of_sign_ups_sets_off_an_alarm(limited):
    alarm = limited.one("aws:cloudwatch/metricAlarm:MetricAlarm", "-gate-requests").inputs

    assert (alarm["namespace"], alarm["metricName"], alarm["statistic"]) == ("AWS/Lambda", "Invocations", "Sum")
    assert alarm["dimensions"] == {"FunctionName": "fairbuddy-test-gate"}
    assert (alarm["threshold"], alarm["period"], alarm["alarmActions"]) == (500, 300, [TOPIC])


# Alarms


def test_alarms_and_budget_only_with_an_address():
    silent = {resource.type for resource in build().resources}

    assert not any("sns" in type_ or "budget" in type_ or "metricAlarm" in type_ for type_ in silent)


def test_alarms():
    stack = build(**EVERYTHING)

    assert stack.one("aws:sns/topicSubscription:TopicSubscription").inputs["protocol"] == "email"
    assert {
        (
            a.name.removeprefix("fairbuddy-test-"),
            a.inputs["namespace"],
            a.inputs["metricName"],
            a.inputs["threshold"],
            a.inputs["period"],
        )
        for a in stack.all("aws:cloudwatch/metricAlarm:MetricAlarm")
    } == {
        ("errors", "AWS/Lambda", "Errors", 1, 300),
        ("notify-errors", "AWS/Lambda", "Errors", 1, 300),
        ("throttles", "AWS/Lambda", "Throttles", 1, 300),
        ("5xx", "AWS/ApiGateway", "5xx", 5, 300),
        ("4xx", "AWS/ApiGateway", "4xx", 500, 300),
        ("requests", "AWS/ApiGateway", "Count", 5000, 300),
        ("writes", "AWS/DynamoDB", "ConsumedWriteCapacityUnits", 60_000, 300),
        ("balance-drift", "fairbuddy-test", "BalanceDrift", 1, 300),
    }
    # At once, and over only after a quiet hour: whoever comes and goes cannot send a mail every five minutes.
    assert {
        (a.inputs["datapointsToAlarm"], a.inputs["evaluationPeriods"])
        for a in stack.all("aws:cloudwatch/metricAlarm:MetricAlarm")
    } == {(1, 12)}
    failing = {
        name: stack.one("aws:cloudwatch/metricAlarm:MetricAlarm", name).inputs["dimensions"]
        for name in ("test-errors", "test-notify-errors")
    }
    assert failing == {
        "test-errors": {"FunctionName": "fairbuddy-test-lambda"},
        "test-notify-errors": {"FunctionName": "fairbuddy-test-notify"},
    }
    writes = stack.one("aws:cloudwatch/metricAlarm:MetricAlarm", "-writes").inputs
    assert (writes["dimensions"], writes["statistic"]) == ({"TableName": "fairbuddy-test"}, "Sum")
    drift = stack.one("aws:cloudwatch/logMetricFilter:LogMetricFilter").inputs
    assert drift["logGroupName"] == "/aws/lambda/fairbuddy-test-api"
    assert drift["pattern"] == '"balance_drift"'
    assert drift["metricTransformation"] == {"namespace": "fairbuddy-test", "name": "BalanceDrift", "value": "1"}


@pytest.mark.parametrize(("config", "limit"), [({}, "10"), ({"monthlyBudgetUsd": "25"}, "25")])
def test_budget(config, limit):
    budget = build(**EVERYTHING, **config).one("aws:budgets/budget:Budget").inputs

    assert (budget["limitAmount"], budget["limitUnit"], budget["timeUnit"]) == (limit, "USD", "MONTHLY")
    assert rpc.is_rpc_secret(budget["notifications"])
    notifications = rpc.unwrap_rpc_secret(budget["notifications"])
    assert [(n["notificationType"], n["threshold"]) for n in notifications] == [
        ("ACTUAL", 80),
        ("FORECASTED", 100),
    ]


# Site hosting


def test_no_hosting_by_default():
    stack = build()

    assert not any("cloudfront" in resource.type for resource in stack.resources)
    assert [bucket.name for bucket in stack.all(BUCKET)] == ["fairbuddy-test-images"]


def test_distribution():
    site = build(**EVERYTHING).one("aws:cloudfront/distribution:Distribution").inputs

    assert (site["httpVersion"], site["priceClass"]) == ("http2and3", "PriceClass_100")
    (origin,) = site["origins"]
    assert origin["domainName"] == "fairbuddy-test-site.s3.eu-central-1.amazonaws.com"
    assert origin["originAccessControlId"] == "fairbuddy-test-site-id"
    (static,) = site["orderedCacheBehaviors"]
    assert static["pathPattern"] == "/_next/static/*"
    assert "functionAssociations" not in static
    functions = {f["eventType"]: f["functionArn"] for f in site["defaultCacheBehavior"]["functionAssociations"]}
    assert functions == {
        "viewer-request": "arn:aws:aws:cloudfront/function:Function:fairbuddy-test-index",
        "viewer-response": "arn:aws:aws:cloudfront/function:Function:fairbuddy-test-headers",
    }
    for behavior in (static, site["defaultCacheBehavior"]):
        assert behavior["viewerProtocolPolicy"] == "redirect-to-https"
        assert behavior["compress"] is True
        assert behavior["allowedMethods"] == ["GET", "HEAD"]
        # The free plan of CloudFront allows only policies of AWS. This one is called SecurityHeadersPolicy.
        assert behavior["responseHeadersPolicyId"] == "67f7725c-6f97-4210-82d7-5512b31e9d03"
    (missing,) = site["customErrorResponses"]
    assert (missing["errorCode"], missing["responseCode"], missing["responsePagePath"]) == (403, 404, "/404.html")


def test_the_free_plan_covers_the_site_and_its_firewall():
    stack = build(**EVERYTHING, freePlan="true")
    site = stack.one("aws:cloudfront/distribution:Distribution").inputs
    firewall = stack.one("aws:wafv2/webAcl:WebAcl").inputs
    plan = stack.one("aws:pricingplanmanager/subscription:Subscription").inputs

    assert site["webAclId"] == "arn:aws:aws:wafv2/webAcl:WebAcl:fairbuddy-test-site"
    assert plan == {
        "planFamily": "CloudFront",
        "planTier": "FREE",
        "resourceArns": ["arn:aws:aws:cloudfront/distribution:Distribution:fairbuddy-test-site", site["webAclId"]],
        "timeouts": {"create": "15m"},
    }
    assert site["priceClass"] == "PriceClass_All"
    assert (firewall["scope"], firewall["region"]) == ("CLOUDFRONT", "us-east-1")
    assert firewall["defaultAction"] == {"allow": {}}
    (rule,) = firewall["rules"]
    assert rule["action"] == {"block": {}}
    assert rule["statement"]["rateBasedStatement"] == {
        "aggregateKeyType": "IP",
        "evaluationWindowSec": 300,
        "limit": 10_000,
    }


def test_without_the_plan_there_is_no_firewall_to_pay_for():
    stack = build(**EVERYTHING)

    assert "webAclId" not in stack.one("aws:cloudfront/distribution:Distribution").inputs
    assert not stack.all("aws:wafv2/webAcl:WebAcl") + stack.all("aws:pricingplanmanager/subscription:Subscription")


def test_a_domain_of_its_own():
    domain = "fair.example.com"
    stack = build(**EVERYTHING, domain=domain)

    site = stack.one("aws:cloudfront/distribution:Distribution").inputs
    certificate = stack.one("aws:acm/certificate:Certificate").inputs
    assert site["aliases"] == [domain]
    assert site["viewerCertificate"] == {
        "acmCertificateArn": "issued",
        "minimumProtocolVersion": "TLSv1.2_2021",
        "sslSupportMethod": "sni-only",
    }
    assert (certificate["domainName"], certificate["region"]) == (domain, "us-east-1")
    assert stack.one("aws:acm/certificateValidation:CertificateValidation").inputs["region"] == "us-east-1"
    assert stack.outputs["site_record"] == f"{domain} CNAME {CLOUDFRONT.removeprefix('https://')}"
    assert stack.outputs["certificate_record"] == "_a.fair.example.com CNAME _b.acm-validations.aws"
    assert stack.outputs["site_url"] == f"https://{domain}"
    assert stack.outputs["passkey_domain"] == domain
    # The address of CloudFront goes on working, so that nobody loses what they have stored there.
    origins = stack.one("aws:apigatewayv2/api:Api").inputs["corsConfiguration"]["allowOrigins"]
    assert {CLOUDFRONT, f"https://{domain}"} <= set(origins)
    environment = stack.one("aws:lambda/function:Function", "-notify").inputs["environment"]
    assert rpc.unwrap_rpc_secret(environment)["variables"]["SITE_URL"] == f"https://{domain}"


def test_the_stack_makes_the_dns_entries_at_cloudflare():
    stack = build(**AT_CLOUDFLARE)

    direct = {"zoneId": "zone", "type": "CNAME", "ttl": 1, "proxied": False}
    records = {record.name: record.inputs for record in stack.all("cloudflare:index/dnsRecord:DnsRecord")}
    assert records == {
        "fairbuddy-test-certificate": {
            "name": "_a.fair.example.com",
            "content": "_b.acm-validations.aws",
            **direct,
        },
        "fairbuddy-test-site": {
            "name": "fair.example.com",
            "content": CLOUDFRONT.removeprefix("https://"),
            **direct,
        },
    }
    assert not {"certificate_record", "site_record"} & set(stack.outputs)


@pytest.mark.parametrize(
    ("config", "missing"),
    [
        ({"domain": "fair.example.com"}, "hostSite"),
        ({**EVERYTHING, "cloudflareZone": "zone"}, "domain"),
        ({"freePlan": "true"}, "hostSite"),
        ({"hostSite": "true", "protect": "true"}, "alertEmail"),
        ({"maxAccounts": "100"}, "alertEmail"),
    ],
)
def test_some_settings_need_another(config, missing):
    with pytest.raises(ValueError, match=f"set fairbuddy:{missing}"):
        build(**config)


@pytest.mark.parametrize("path", INFRASTRUCTURE.glob("Pulumi.*.yaml"), ids=lambda path: path.stem)
def test_the_address_for_alarms_is_there_and_never_readable(path):
    """Found here and not by the deployment. The repository is public."""
    settings = yaml.safe_load(path.read_text())["config"]
    address = settings.get("fairbuddy:alertEmail")

    assert address or settings.get("fairbuddy:protect") != "true"
    assert address is None or set(address) == {"secure"}


def test_only_our_distribution_reads_the_site_bucket():
    policy = statements(build(**EVERYTHING), "aws:s3/bucketPolicy:BucketPolicy", "-site")

    (allow,) = [statement for statement in policy if statement["Effect"] == "Allow"]
    assert allow["Principal"] == {"Service": "cloudfront.amazonaws.com"}
    assert allow["Action"] == "s3:GetObject"
    assert allow["Condition"] == {
        "StringEquals": {"AWS:SourceArn": "arn:aws:aws:cloudfront/distribution:Distribution:fairbuddy-test-site"},
    }


def run(function, event):
    """Return what a CloudFront function makes of an event."""
    code = build(**EVERYTHING).one("aws:cloudfront/function:Function", function).inputs["code"]
    script = f"{code}\nconsole.log(JSON.stringify(handler({json.dumps(event)})))"
    done = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)  # noqa: S603, S607
    return json.loads(done.stdout)


def test_security_headers():
    response = {"statusCode": 200, "headers": {"etag": {"value": "1"}, "x-frame-options": {"value": "SAMEORIGIN"}}}

    assert run("-headers", {"response": response}) == {
        "statusCode": 200,
        "headers": {
            "etag": {"value": "1"},
            "content-security-policy": {"value": "frame-ancestors 'none'"},
            "cross-origin-opener-policy": {"value": "same-origin"},
            "permissions-policy": {"value": "camera=(), geolocation=(), microphone=()"},
            "x-frame-options": {"value": "DENY"},
        },
    }


@pytest.mark.parametrize(
    ("uri", "expected"),
    [
        ("/", "/index.html"),
        ("/groups/", "/groups/index.html"),
        ("/groups", "/groups/index.html"),
        ("/sw.js", "/sw.js"),
        ("/groups/__next._tree.txt", "/groups/__next._tree.txt"),
        ("/v1.2/groups", "/v1.2/groups/index.html"),
    ],
)
def test_directory_urls_get_their_index_file(uri, expected):
    assert run("-index", {"request": {"uri": uri}}) == {"uri": expected}


# Outputs


def test_outputs():
    outputs = build().outputs

    assert outputs == {
        "table_name": "fairbuddy-test",
        "api_url": "https://api.execute-api.eu-central-1.amazonaws.com",
        "auth_url": "https://cognito-idp.eu-central-1.amazonaws.com",
        "user_pool_id": "fairbuddy-test-id",
        "user_pool_client_id": "fairbuddy-test-web-id",
        "passkey_domain": "nobuddy.org",
        "images_url": "https://fairbuddy-test-images.s3.eu-central-1.amazonaws.com",
        "push_key": POINT,
    }
    assert build(**EVERYTHING).outputs == outputs | {
        "site_url": CLOUDFRONT,
        "site_bucket": "fairbuddy-test-site-id",
        "site_distribution_id": "fairbuddy-test-site-id",
    }
