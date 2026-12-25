"""The one Lambda behind the HTTP API. The scheduler calls it too, with the name of a job."""

from typing import TYPE_CHECKING, Any

from aws_lambda_powertools import Logger
from aws_lambda_powertools.logging import correlation_paths

from fairbuddy_api import jobs
from fairbuddy_api.routes import app

if TYPE_CHECKING:  # pragma: no mutate
    from aws_lambda_powertools.utilities.typing import LambdaContext

logger = Logger()


@logger.inject_lambda_context(correlation_id_path=correlation_paths.API_GATEWAY_HTTP)
def lambda_handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    """Answer an HTTP request from API Gateway, or run a job."""
    if "job" in event:
        return jobs.run(event, context)
    return app.resolve(event, context)
