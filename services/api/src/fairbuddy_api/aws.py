"""Clients for AWS. Uses botocore alone, which starts faster than boto3."""

from typing import Any

import botocore.session
from botocore.config import Config

_session = botocore.session.get_session()

# All attempts together have to fit into the 10 seconds of the Lambda.
_DEFAULTS = {
    "connect_timeout": 1,
    "read_timeout": 2,
    "retries": {"mode": "standard", "total_max_attempts": 3},
    "tcp_keepalive": True,
}


def client(service: str, endpoint_url: str | None = None, **config: object) -> Any:  # noqa: ANN401
    """Return a client. Its methods come from a service description at runtime, hence no type."""
    return _session.create_client(service, endpoint_url=endpoint_url, config=Config(**{**_DEFAULTS, **config}))
