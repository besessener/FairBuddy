"""Defines the HTTP API with a Cognito JWT authorizer in front of the Lambda.

There is deliberately no `OPTIONS` or `ANY` route: API Gateway then answers preflights itself.
"""

import json

import pulumi_aws as aws
from cognito import client, issuer
from function import function
from hosting import origins
from roles import LOG_DAYS
from settings import max_accounts, prefix

METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
# What works without an account. The site asks the second one whether sign-up is open, so that one is always there.
PUBLIC = {
    "invite-preview": "GET /public/invites/{code}",
    "access": "GET /public/access",
}
if max_accounts:
    PUBLIC |= {
        "access-ask": "POST /public/access",
        "access-look": "GET /public/access/{code}",
        "access-allow": "POST /public/access/{code}",
    }
REQUESTS_PER_SECOND = 20
# Two of them ask Cognito how many accounts there are, and it answers only 15 times a second in the whole AWS account.
PUBLIC_REQUESTS_PER_SECOND = 5

api = aws.apigatewayv2.Api(
    prefix,
    protocol_type="HTTP",
    cors_configuration=aws.apigatewayv2.ApiCorsConfigurationArgs(
        allow_origins=origins,
        allow_methods=METHODS,
        allow_headers=["authorization", "content-type"],
        expose_headers=["retry-after"],
        max_age=7200,
    ),
)

authorizer = aws.apigatewayv2.Authorizer(
    f"{prefix}-cognito",
    api_id=api.id,
    authorizer_type="JWT",
    identity_sources=["$request.header.Authorization"],
    jwt_configuration=aws.apigatewayv2.AuthorizerJwtConfigurationArgs(issuer=issuer, audiences=[client.id]),
)

integration = aws.apigatewayv2.Integration(
    prefix,
    api_id=api.id,
    integration_type="AWS_PROXY",
    integration_uri=function.arn,
    payload_format_version="2.0",
)
target = integration.id.apply(lambda integration_id: f"integrations/{integration_id}")

for method in METHODS:
    aws.apigatewayv2.Route(
        f"{prefix}-{method.lower()}",
        api_id=api.id,
        route_key=f"{method} /{{proxy+}}",
        target=target,
        authorization_type="JWT",
        authorizer_id=authorizer.id,
        # Only access tokens carry this scope, so an ID token is refused.
        authorization_scopes=["aws.cognito.signin.user.admin"],
    )
public_routes = [
    aws.apigatewayv2.Route(
        f"{prefix}-{name}",
        api_id=api.id,
        route_key=route_key,
        target=target,
        authorization_type="NONE",
    )
    for name, route_key in PUBLIC.items()
]

# With the prefix `/aws/vendedlogs/`, many stacks fit into the one policy with which AWS lets the API write.
access_log = aws.cloudwatch.LogGroup(
    f"{prefix}-access",
    name=f"/aws/vendedlogs/{prefix}-access",
    retention_in_days=LOG_DAYS,
)
# Neither the path nor the address: the path can hold the code of an invitation.
LOGGED = {
    "id": "$context.requestId",  # Without an id AWS refuses the format.
    "account": "$context.authorizer.claims.sub",
    "route": "$context.routeKey",
    "status": "$context.status",
    "ms": "$context.responseLatency",
    "bytes": "$context.responseLength",
}

stage = aws.apigatewayv2.Stage(
    prefix,
    api_id=api.id,
    name="$default",
    auto_deploy=True,
    access_log_settings=aws.apigatewayv2.StageAccessLogSettingsArgs(
        destination_arn=access_log.arn,
        format=json.dumps(LOGGED),
    ),
    default_route_settings=aws.apigatewayv2.StageDefaultRouteSettingsArgs(
        throttling_rate_limit=REQUESTS_PER_SECOND,
        throttling_burst_limit=100,
    ),
    route_settings=[
        aws.apigatewayv2.StageRouteSettingArgs(
            # From the route, not the constant: the stage may only name a route that exists.
            route_key=route.route_key,
            throttling_rate_limit=PUBLIC_REQUESTS_PER_SECOND,
            throttling_burst_limit=10,
        )
        for route in public_routes
    ],
)

aws.lambda_.Permission(
    f"{prefix}-invoke",
    action="lambda:InvokeFunction",
    function=function.name,
    principal="apigateway.amazonaws.com",
    source_arn=api.execution_arn.apply(lambda arn: f"{arn}/*/*"),
)

# The invoke URL ends in a slash, and the site adds paths that start with one.
api_url = stage.invoke_url.apply(lambda url: url.rstrip("/"))
