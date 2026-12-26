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
    f"{BUCKET}/images",
}
STATELESS = {
    "aws:apigatewayv2/api:Api",
    "aws:apigatewayv2/authorizer:Authorizer",
    "aws:apigatewayv2/integration:Integration",
    "aws:apigatewayv2/route:Route",
    "aws:apigatewayv2/stage:Stage",
    "aws:budgets/budget:Budget",
    "aws:cloudfront/distribution:Distribution",
    "aws:cloudfront/function:Function",
    "aws:cloudfront/originAccessControl:OriginAccessControl",
    "aws:cloudfront/responseHeadersPolicy:ResponseHeadersPolicy",
    "aws:cloudwatch/eventRule:EventRule",
    "aws:cloudwatch/eventTarget:EventTarget",
    "aws:cloudwatch/logGroup:LogGroup",
    "aws:cloudwatch/logMetricFilter:LogMetricFilter",
    "aws:cloudwatch/metricAlarm:MetricAlarm",
    "aws:cognito/userPoolClient:UserPoolClient",
    "aws:iam/role:Role",
    "aws:iam/rolePolicy:RolePolicy",
    "aws:lambda/function:Function",
    "aws:lambda/permission:Permission",
    "aws:s3/bucketCorsConfiguration:BucketCorsConfiguration",
    "aws:s3/bucketLifecycleConfiguration:BucketLifecycleConfiguration",
    "aws:s3/bucketPolicy:BucketPolicy",
    "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
    "aws:s3/bucketServerSideEncryptionConfiguration:BucketServerSideEncryptionConfiguration",
    "aws:s3/bucketVersioning:BucketVersioning",
    "aws:sns/topic:Topic",
    "aws:sns/topicSubscription:TopicSubscription",
    f"{BUCKET}/site",
}

SITE = "https://nobuddy.org"
LOCALHOST = "http://localhost:3000"
CLOUDFRONT = "https://d111111abcdef8.cloudfront.net"
EVERYTHING = {"hostSite": "true", "alertEmail": "alerts@example.com"}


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
            BUCKET: {
                "arn": f"arn:aws:s3:::{args.name}",
                "bucketRegionalDomainName": f"{args.name}.s3.{region}.amazonaws.com",
            },
            "aws:apigatewayv2/api:Api": {"executionArn": "arn:aws:execute-api:eu-central-1:123456789012:api"},
            "aws:apigatewayv2/stage:Stage": {"invokeUrl": f"https://api.execute-api.{region}.amazonaws.com/"},
            "aws:cloudfront/distribution:Distribution": {"domainName": CLOUDFRONT.removeprefix("https://")},
            "aws:cognito/userPool:UserPool": {"endpoint": f"cognito-idp.{region}.amazonaws.com/pool"},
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


def statements(stack: Stack, type_: str, name: str) -> list[dict]:
    return json.loads(stack.one(type_, name).inputs["policy"])["Statement"]


@pytest.fixture(params=[{}, EVERYTHING, {**EVERYTHING, "protect": "true"}], ids=["plain", "everything", "protected"])
def stack(request):
    return build(**request.param)


# Protection


def test_every_resource_type_is_classified():
    kinds = {kind(resource) for resource in build(**EVERYTHING).resources}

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


def test_all_names_come_from_the_stack_name(stack):
    assert all(resource.name.startswith("fairbuddy-test") for resource in stack.resources)
    explicit = {resource.inputs["name"] for resource in stack.resources if "name" in resource.inputs}
    assert explicit - {"$default", "BalanceDrift"} == {
        "/aws/lambda/fairbuddy-test-api",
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


def test_only_the_invite_preview_works_without_a_token(stack):
    routes = {route.inputs["routeKey"]: route.inputs for route in stack.all("aws:apigatewayv2/route:Route")}

    assert set(routes) == {
        "GET /{proxy+}",
        "POST /{proxy+}",
        "PUT /{proxy+}",
        "PATCH /{proxy+}",
        "DELETE /{proxy+}",
        "GET /public/invites/{code}",
    }
    assert routes.pop("GET /public/invites/{code}")["authorizationType"] == "NONE"
    for route in routes.values():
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


def test_throttles(stack):
    stage = stack.one("aws:apigatewayv2/stage:Stage").inputs

    assert stage["defaultRouteSettings"] == {"throttlingRateLimit": 50, "throttlingBurstLimit": 100}
    assert stage["routeSettings"] == [
        {"routeKey": "GET /public/invites/{code}", "throttlingRateLimit": 5, "throttlingBurstLimit": 10},
    ]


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

    assert [group.inputs["retentionInDays"] for group in groups] == [14, 14]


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
        ({"protect": "true"}, [SITE]),
        ({"siteUrl": "https://ada.example.com/FairBuddy"}, ["https://ada.example.com", LOCALHOST]),
        ({"hostSite": "true"}, [SITE, LOCALHOST, CLOUDFRONT]),
        ({"hostSite": "true", "protect": "true"}, [SITE, CLOUDFRONT]),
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


def test_function(stack):
    function = stack.one("aws:lambda/function:Function").inputs

    assert function["runtime"] == "python3.14"
    assert function["architectures"] == ["arm64"]
    assert function["handler"] == "fairbuddy_api.main.lambda_handler"
    assert (function["memorySize"], function["timeout"]) == (1024, 10)
    assert function["environment"]["variables"] == {
        "TABLE_NAME": "fairbuddy-test",
        "IMAGES_BUCKET": "fairbuddy-test-images-id",
        "AUTH_URL": "https://cognito-idp.eu-central-1.amazonaws.com",
    }


def test_the_role_may_do_exactly_this(stack):
    table = "arn:aws:aws:dynamodb/table:Table:fairbuddy-test"
    images = "arn:aws:s3:::fairbuddy-test-images"
    allowed = set()
    for statement in statements(stack, "aws:iam/rolePolicy:RolePolicy", "-lambda"):
        assert statement["Effect"] == "Allow"
        actions, resources = statement["Action"], statement["Resource"]
        for action in [actions] if isinstance(actions, str) else actions:
            allowed |= {(action, r) for r in ([resources] if isinstance(resources, str) else resources)}

    logs = "arn:aws:aws:cloudwatch/logGroup:LogGroup:fairbuddy-test-lambda:*"
    item_actions = "GetItem PutItem UpdateItem DeleteItem Query BatchGetItem BatchWriteItem ConditionCheckItem"
    assert allowed == {
        ("logs:CreateLogStream", logs),
        ("logs:PutLogEvents", logs),
        *((f"dynamodb:{action}", table) for action in item_actions.split()),
        ("dynamodb:Query", f"{table}/index/gsi1"),
        *(
            (f"s3:{action}Object", f"{images}/{prefix}/*")
            for action in ("Put", "Get", "Delete")
            for prefix in ("pending", "images")
        ),
        ("s3:ListBucket", images),
    }


def test_github_can_only_make_roles_that_stay_within_the_boundary():
    boundary = "arn:aws:iam::123456789012:policy/fairbuddy-test-boundary"

    roles = build(boundary="true", **EVERYTHING).all("aws:iam/role:Role")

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

    def service(resource: str) -> str:
        return "Logs" if "logGroup" in resource else "Images" if ":s3:" in resource else "Table"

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
BUCKETS = {"s3:ListBucket", "s3:ListTagsForResource", "s3:Get*Configuration", "s3:GetBucket*"}


def test_github_only_looks_at_the_settings_of_what_holds_data():
    images = "arn:aws:s3:::fairbuddy-test-images-1"
    allowed = {
        action
        for statement in github_policy("deploy")
        for action in as_set(statement["Action"])
        for resource in as_set(statement["Resource"])
        if action.startswith(("dynamodb:", "cognito-idp:", "*"))
        or (action.startswith("s3:") and any(fnmatch(name, resource) for name in (images, f"{images}/photo")))
    }

    assert allowed == DATA | BUCKETS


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

    assert len(policies) >= 3  # noqa: PLR2004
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


def test_only_our_api_and_our_rule_may_invoke_the_function(stack):
    permissions = {p.inputs["principal"]: p.inputs["sourceArn"] for p in stack.all("aws:lambda/permission:Permission")}

    assert permissions == {
        "apigateway.amazonaws.com": "arn:aws:execute-api:eu-central-1:123456789012:api/*/*",
        "events.amazonaws.com": "arn:aws:aws:cloudwatch/eventRule:EventRule:fairbuddy-test-sweep",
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


# Alarms


def test_alarms_and_budget_only_with_an_address():
    silent = {resource.type for resource in build().resources}

    assert not any("sns" in type_ or "budget" in type_ or "metricAlarm" in type_ for type_ in silent)


def test_alarms():
    stack = build(**EVERYTHING)

    assert stack.one("aws:sns/topicSubscription:TopicSubscription").inputs["protocol"] == "email"
    assert {
        (a.inputs["namespace"], a.inputs["metricName"], a.inputs["threshold"], a.inputs["period"])
        for a in stack.all("aws:cloudwatch/metricAlarm:MetricAlarm")
    } == {
        ("AWS/Lambda", "Errors", 1, 300),
        ("AWS/Lambda", "Throttles", 1, 300),
        ("AWS/ApiGateway", "5xx", 5, 300),
        ("AWS/ApiGateway", "4xx", 500, 300),
        ("AWS/DynamoDB", "ConsumedWriteCapacityUnits", 60_000, 300),
        ("fairbuddy-test", "BalanceDrift", 1, 300),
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
    (function,) = site["defaultCacheBehavior"]["functionAssociations"]
    assert function["eventType"] == "viewer-request"
    for behavior in (static, site["defaultCacheBehavior"]):
        assert behavior["viewerProtocolPolicy"] == "redirect-to-https"
        assert behavior["compress"] is True
        assert behavior["allowedMethods"] == ["GET", "HEAD"]
        assert behavior["responseHeadersPolicyId"] == "fairbuddy-test-site-id"
    (missing,) = site["customErrorResponses"]
    assert (missing["errorCode"], missing["responseCode"], missing["responsePagePath"]) == (403, 404, "/404.html")


def test_only_our_distribution_reads_the_site_bucket():
    policy = statements(build(**EVERYTHING), "aws:s3/bucketPolicy:BucketPolicy", "-site")

    (allow,) = [statement for statement in policy if statement["Effect"] == "Allow"]
    assert allow["Principal"] == {"Service": "cloudfront.amazonaws.com"}
    assert allow["Action"] == "s3:GetObject"
    assert allow["Condition"] == {
        "StringEquals": {"AWS:SourceArn": "arn:aws:aws:cloudfront/distribution:Distribution:fairbuddy-test-site"},
    }


def test_security_headers():
    policy = build(**EVERYTHING).one("aws:cloudfront/responseHeadersPolicy:ResponseHeadersPolicy").inputs
    headers = policy["securityHeadersConfig"]

    assert headers["contentSecurityPolicy"]["contentSecurityPolicy"] == "frame-ancestors 'none'"
    assert headers["frameOptions"]["frameOption"] == "DENY"
    assert headers["strictTransportSecurity"]["accessControlMaxAgeSec"] == 63072000  # noqa: PLR2004
    assert headers["referrerPolicy"]["referrerPolicy"] == "strict-origin-when-cross-origin"
    assert "contentTypeOptions" in headers
    assert all(header["override"] for header in headers.values())
    assert {item["header"]: (item["value"], item["override"]) for item in policy["customHeadersConfig"]["items"]} == {
        "Cross-Origin-Opener-Policy": ("same-origin", True),
        "Permissions-Policy": ("camera=(), geolocation=(), microphone=()", True),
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
    code = build(**EVERYTHING).one("aws:cloudfront/function:Function").inputs["code"]
    script = f"{code}\nconsole.log(handler({json.dumps({'request': {'uri': uri}})}).uri)"

    done = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)  # noqa: S603, S607

    assert done.stdout.strip() == expected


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
    }
    assert build(**EVERYTHING).outputs == outputs | {
        "site_url": CLOUDFRONT,
        "site_bucket": "fairbuddy-test-site-id",
        "site_distribution_id": "fairbuddy-test-site-id",
    }
