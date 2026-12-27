"""How many accounts there may be, and emails to the owner of the site. Both the API and the gate need them."""

import os
from functools import cache
from typing import Any

from aws_lambda_powertools import Logger
from botocore.exceptions import BotoCoreError, ClientError

from fairbuddy_api import aws, clock, store
from fairbuddy_api.errors import ApiError

logger = Logger(child=True)

_WARN_PERCENT = 80
_WEEK_S = 7 * 86_400
# Longer than the gate or the API may run.
_TRY_S = 60


@cache
def _quick_client(service: str, url: str | None = None) -> Any:  # noqa: ANN401
    """Return a client, made on first use: most requests need none. The gate has 5 seconds for everything."""
    retries = {"mode": "standard", "total_max_attempts": 2}
    return aws.client(service, url, read_timeout=1, retries=retries)


def limit() -> int | None:
    """Return how many accounts there may be. None: everybody may sign up."""
    most = os.environ.get("ACCOUNT_LIMIT")
    return int(most) if most else None


def is_full(pool: str) -> bool:
    """Tell whether there is no room for one more account."""
    return _count(pool) >= int(os.environ["ACCOUNT_LIMIT"])


def is_full_or_warn(pool: str) -> bool:
    """Tell the same when somebody wants to get in, and tell the owner when it gets tight."""
    count, most = _count(pool), int(os.environ["ACCOUNT_LIMIT"])
    if count * 100 >= most * _WARN_PERCENT:
        _warn(count, most)
    return count >= most


def _count(pool: str) -> int:
    """Return about how many accounts there are. Cognito only estimates it, so a few more than allowed can get in."""
    # The gate knows no AUTH_URL: that comes from the pool, which needs the gate first.
    cognito = _quick_client("cognito-idp", os.environ.get("AUTH_URL"))
    return cognito.describe_user_pool(UserPoolId=pool)["UserPool"]["EstimatedNumberOfUsers"]


def _warn(count: int, most: int) -> None:
    """Write to the owner, at most once a week. If that fails, nobody has to stay outside for it."""
    now = clock.now_s()
    try:
        # The mark counts for a week only once the email is out, so it cannot outlive a run that failed or was cut off.
        _mark_warned(now + _TRY_S, {"until": store.Ended(now)})
        tell_owner(
            "FairBuddy is getting full",
            f"FairBuddy has about {count} accounts, and {most} are allowed. After that nobody new gets in, not even "
            "with an invitation.\n\nThe setting fairbuddy:maxAccounts makes room for more.\n",
        )
        _mark_warned(now + _WEEK_S)
    except store.ChangedError:
        return  # Somebody has told them this week, or is doing so.
    except (ApiError, BotoCoreError, ClientError) as error:
        logger.warning("owner_not_warned", reason=type(error).__name__)


def _mark_warned(until: int, seen: dict[str, object] | None = None) -> None:
    """Remember until when nobody has to tell the owner again."""
    store.transact([store.put_item(store.new_item(store.warned_key(), until=until), seen)])


def tell_owner(subject: str, text: str) -> None:
    """Send an email to whoever gets the alarms."""
    _quick_client("sns").publish(TopicArn=os.environ["TOPIC_ARN"], Subject=subject, Message=text)
