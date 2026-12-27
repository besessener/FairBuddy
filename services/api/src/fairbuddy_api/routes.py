"""The routes: who asks, for what, and which function answers."""

import json
from http import HTTPStatus
from typing import TYPE_CHECKING, Any, cast

from aws_lambda_powertools import Logger
from aws_lambda_powertools.event_handler import APIGatewayHttpResolver, Response, content_types
from botocore.exceptions import ClientError, HTTPClientError
from botocore.exceptions import ConnectionError as NoConnectionError

from fairbuddy_api import access, activity, devices, entries, groups, images, invites, members, profile, rules, schemas
from fairbuddy_api.domain.ids import is_id
from fairbuddy_api.errors import ApiError, Refusal
from fairbuddy_api.ledger import load_group
from fairbuddy_api.schemas import read_body, read_query

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Callable

    from fairbuddy_api.domain.entry import EntryInput, NewEntry

logger = Logger(child=True)
app = APIGatewayHttpResolver()

_BODY_BYTES = 128 * 1024
_IMPORT_BYTES = 512 * 1024
_COMPRESS_FROM = 1024
_OVERLOADED = {
    # Cognito, when it cannot send an email, or has sent all of this day. AWS does not say which of them is for what.
    "CodeDeliveryFailureException",
    "LimitExceededException",
    "InternalServerError",
    "ProvisionedThroughputExceededException",
    "RequestLimitExceeded",
    "SlowDown",
    "ThrottlingException",
    "TooManyRequestsException",
    "TransactionInProgressException",
}

# A body, or a body and whether it was created just now. None: nothing to say.
type Answer = dict[str, Any] | tuple[dict[str, Any], bool] | None


def _send(status: int, body: dict[str, Any] | None, headers: dict[str, str] | None = None) -> Response:
    text = None if body is None else json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    return Response(
        status_code=status,
        content_type=content_types.APPLICATION_JSON if text else None,
        body=text,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", **(headers or {})},
        compress=text is not None and len(text) >= _COMPRESS_FROM,
    )


def _route(
    method: str,
    rule: str,
    success: HTTPStatus = HTTPStatus.OK,
) -> Callable[[Callable[..., Answer]], Callable[..., Answer]]:
    """Register a function that gets the ids of the path. A malformed id is a thing that does not exist."""

    def register(answer: Callable[..., Answer]) -> Callable[..., Answer]:
        def run(**ids: str) -> Response:
            if not all(name == "code" or is_id(value) for name, value in ids.items()):
                raise ApiError(Refusal.NOT_FOUND)
            result = answer(**ids)
            if result is None:
                return _send(HTTPStatus.NO_CONTENT, None)
            body, is_new = result if isinstance(result, tuple) else (result, False)
            return _send(HTTPStatus.CREATED if is_new else success, body)

        app.route(rule, method=method)(run)
        return answer

    return register


def _claims() -> dict[str, str]:
    """Return what the token says that API Gateway has checked. Nothing else says who is asking."""
    authorizer = app.current_event.raw_event["requestContext"].get("authorizer")
    if not authorizer:
        raise ApiError(Refusal.UNAUTHORIZED)
    return authorizer["jwt"]["claims"]


def _user() -> str:
    """Return the account of the token."""
    return _claims()["sub"]


def _body[M: schemas.Model](model: type[M], most: int = _BODY_BYTES) -> M:
    """Read the body, but look at its size first."""
    try:
        text = app.current_event.decoded_body or ""
    except ValueError as error:  # Base64 of something that is no text.
        raise ApiError(Refusal.BAD_JSON) from error
    body = text.encode("utf-8", "surrogatepass")
    if len(body) > most:
        raise ApiError(Refusal.TOO_LARGE)
    return read_body(model, body)


def _query[M: schemas.Model](model: type[M]) -> M:
    return read_query(model, app.current_event.query_string_parameters)


# ---------------------------------------------------------------- errors


@app.exception_handler(ApiError)
def _refuse(error: ApiError) -> Response:
    headers = {"Retry-After": "1"} if error.code is Refusal.BUSY else None
    return _send(error.status, error.body(), headers)


@app.not_found
def _find_nothing(_: Exception) -> Response:
    return _refuse(ApiError(Refusal.NOT_FOUND))


@app.exception_handler(Exception)
def _fail(error: Exception) -> Response:
    """Log what nobody expected. An overloaded or silent service is worth another try, everything else is not."""
    is_overload = isinstance(error, (HTTPClientError, NoConnectionError)) or (
        isinstance(error, ClientError) and error.response["Error"]["Code"] in _OVERLOADED
    )
    # The pattern of the route, not the path: that would tell the code of an invitation.
    logger.error("request_failed", route=app.context["_route"].rule.pattern, exc_info=error)
    return _refuse(ApiError(Refusal.BUSY if is_overload else Refusal.INTERNAL))


# ---------------------------------------------------------------- me


@_route("GET", "/home")
def _get_home() -> Answer:
    return profile.get_home(_user())


@_route("PUT", "/me")
def _put_profile() -> Answer:
    return profile.put_profile(_user(), _body(schemas.Profile))


@_route("DELETE", "/me")
def _delete_account() -> Answer:
    token = app.current_event.headers.get("authorization", "").partition(" ")[2]
    return profile.delete_account(_user(), token)


@_route("POST", "/me/images")
def _request_face_upload() -> Answer:
    return profile.request_upload(_user()), True


@_route("PUT", "/me/image")
def _set_face() -> Answer:
    return profile.set_image(_user(), _body(schemas.ImageRef).image_id)


@_route("DELETE", "/me/image")
def _delete_face() -> Answer:
    return profile.set_image(_user(), None)


@_route("GET", "/faces")
def _get_faces() -> Answer:
    return profile.get_faces(_user(), _query(schemas.FaceQuery).ids)


@_route("GET", "/me/payment-details")
def _get_my_payment_details() -> Answer:
    return profile.get_payment_details(_user())


@_route("PUT", "/me/payment-details")
def _put_my_payment_details() -> Answer:
    return profile.put_payment_details(_user(), _body(schemas.PaymentDetails))


@_route("PUT", "/me/push")
def _save_device() -> Answer:
    # A number, but API Gateway passes on all claims as texts.
    signed_in = int(_claims()["auth_time"])
    return devices.save(_user(), signed_in, _body(schemas.PushDevice))


@_route("DELETE", "/me/push")
def _forget_devices() -> Answer:
    return devices.forget(_user())


# ---------------------------------------------------------------- groups


@_route("POST", "/groups")
def _create_group() -> Answer:
    return groups.create_group(_user(), _body(schemas.GroupInput))


@_route("GET", "/groups/<group_id>")
def _get_group(group_id: str) -> Answer:
    return groups.get_group(group_id, _user(), _query(schemas.GroupQuery))


@_route("PATCH", "/groups/<group_id>")
def _update_group(group_id: str) -> Answer:
    return groups.update_group(group_id, _user(), _body(schemas.GroupPatch))


@_route("DELETE", "/groups/<group_id>")
def _delete_group(group_id: str) -> Answer:
    return groups.delete_group(group_id, _user(), _query(schemas.Version).version)


@_route("POST", "/groups/<group_id>/restore")
def _restore_group(group_id: str) -> Answer:
    return groups.restore_group(group_id, _user())


@_route("PATCH", "/groups/<group_id>/me")
def _update_group_link(group_id: str) -> Answer:
    return groups.update_link(group_id, _user(), _body(schemas.LinkPatch))


@_route("POST", "/groups/<group_id>/images")
def _request_upload(group_id: str) -> Answer:
    load_group(group_id, _user())
    return images.request_upload(group_id), True


@_route("GET", "/groups/<group_id>/images/<image_id>")
def _get_image_url(group_id: str, image_id: str) -> Answer:
    load_group(group_id, _user())
    return images.view(group_id, image_id)


@_route("PUT", "/groups/<group_id>/image")
def _set_group_image(group_id: str) -> Answer:
    return groups.set_group_image(group_id, _user(), _body(schemas.ImageRef).image_id)


@_route("DELETE", "/groups/<group_id>/image")
def _delete_group_image(group_id: str) -> Answer:
    return groups.set_group_image(group_id, _user(), None)


# ---------------------------------------------------------------- members and invites


@_route("POST", "/groups/<group_id>/members")
def _add_member(group_id: str) -> Answer:
    return members.add_member(group_id, _user(), _body(schemas.NewMember))


@_route("PATCH", "/groups/<group_id>/members/<member_id>")
def _rename_member(group_id: str, member_id: str) -> Answer:
    return members.rename_member(group_id, _user(), member_id, _body(schemas.Rename).name)


@_route("DELETE", "/groups/<group_id>/members/<member_id>")
def _remove_member(group_id: str, member_id: str) -> Answer:
    return members.remove_member(group_id, _user(), member_id)


@_route("POST", "/groups/<group_id>/members/<member_id>/claim")
def _claim_member(group_id: str, member_id: str) -> Answer:
    return members.claim_member(group_id, _user(), member_id)


@_route("GET", "/groups/<group_id>/members/<member_id>/payment-details")
def _get_member_payment_details(group_id: str, member_id: str) -> Answer:
    return profile.get_member_payment_details(group_id, _user(), member_id)


@_route("POST", "/groups/<group_id>/invite")
def _get_invite(group_id: str) -> Answer:
    return invites.get_invite(group_id, _user(), reset=_body(schemas.InviteInput).reset)


@_route("GET", "/public/invites/<code>")
def _preview_invite(code: str) -> Answer:
    return invites.preview_invite(code)


@_route("GET", "/invites/<code>")
def _open_invite(code: str) -> Answer:
    return invites.open_invite(code, _user())


@_route("POST", "/invites/<code>/join")
def _join_invite(code: str) -> Answer:
    return invites.join_invite(code, _user(), _body(schemas.JoinInput))


# ---------------------------------------------------------------- accounts by request


@_route("GET", "/public/access")
def _get_access() -> Answer:
    return access.get_access()


@_route("POST", "/public/access", HTTPStatus.ACCEPTED)
def _ask_for_access() -> Answer:
    return access.ask(_body(schemas.AccessInput))


@_route("GET", "/public/access/<code>")
def _get_access_request(code: str) -> Answer:
    return access.get_request(code)


@_route("POST", "/public/access/<code>")
def _allow_access(code: str) -> Answer:
    return access.allow(code)


# ---------------------------------------------------------------- entries


@_route("GET", "/groups/<group_id>/entries")
def _list_entries(group_id: str) -> Answer:
    return entries.list_entries(group_id, _user(), _query(schemas.EntryQuery))


@_route("POST", "/groups/<group_id>/entries")
def _create_entry(group_id: str) -> Answer:
    return entries.create_entry(group_id, _user(), cast("NewEntry", _body(schemas.NewEntry).data()))


@_route("POST", "/groups/<group_id>/entries/batch")
def _import_entries(group_id: str) -> Answer:
    wanted = _body(schemas.Import, _IMPORT_BYTES)
    return entries.import_entries(group_id, _user(), cast("list[NewEntry]", wanted.data()["entries"]))


@_route("GET", "/groups/<group_id>/entries/<entry_id>")
def _get_entry(group_id: str, entry_id: str) -> Answer:
    return entries.get_entry(group_id, _user(), entry_id)


@_route("PUT", "/groups/<group_id>/entries/<entry_id>")
def _update_entry(group_id: str, entry_id: str) -> Answer:
    update = _body(schemas.EntryUpdate).data()
    version = update.pop("version")
    return entries.update_entry(group_id, _user(), entry_id, cast("EntryInput", update), version)


@_route("DELETE", "/groups/<group_id>/entries/<entry_id>")
def _delete_entry(group_id: str, entry_id: str) -> Answer:
    return entries.delete_entry(group_id, _user(), entry_id, _query(schemas.Version).version)


@_route("POST", "/groups/<group_id>/entries/<entry_id>/restore")
def _restore_entry(group_id: str, entry_id: str) -> Answer:
    return entries.restore_entry(group_id, _user(), entry_id)


@_route("POST", "/groups/<group_id>/entries/<entry_id>/confirm")
def _confirm_entry(group_id: str, entry_id: str) -> Answer:
    return entries.confirm_entry(group_id, _user(), entry_id)


@_route("PUT", "/groups/<group_id>/entries/<entry_id>/image")
def _set_entry_image(group_id: str, entry_id: str) -> Answer:
    return entries.set_entry_image(group_id, _user(), entry_id, _body(schemas.ImageRef).image_id)


@_route("DELETE", "/groups/<group_id>/entries/<entry_id>/image")
def _delete_entry_image(group_id: str, entry_id: str) -> Answer:
    return entries.set_entry_image(group_id, _user(), entry_id, None)


# ---------------------------------------------------------------- rules and activity


@_route("GET", "/groups/<group_id>/rules")
def _list_rules(group_id: str) -> Answer:
    return rules.list_rules(group_id, _user())


@_route("POST", "/groups/<group_id>/rules")
def _create_rule(group_id: str) -> Answer:
    return rules.create_rule(group_id, _user(), _body(schemas.RuleInput))


@_route("PUT", "/groups/<group_id>/rules/<rule_id>")
def _update_rule(group_id: str, rule_id: str) -> Answer:
    return rules.update_rule(group_id, _user(), rule_id, _body(schemas.RuleUpdate))


@_route("DELETE", "/groups/<group_id>/rules/<rule_id>")
def _delete_rule(group_id: str, rule_id: str) -> Answer:
    return rules.delete_rule(group_id, _user(), rule_id, _query(schemas.Version).version)


@_route("GET", "/groups/<group_id>/activity")
def _list_group_activity(group_id: str) -> Answer:
    return activity.list_group_activity(group_id, _user(), _query(schemas.ActivityQuery))


@_route("GET", "/activity")
def _list_activity() -> Answer:
    return profile.list_activity(_user(), _query(schemas.ActivityQuery))
