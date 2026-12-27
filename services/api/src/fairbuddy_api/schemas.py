"""What requests may contain. The shapes are those of client.ts; the rules between fields are in `domain/`."""

import re
from functools import partial
from itertools import pairwise
from typing import TYPE_CHECKING, Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, ValidationError, model_validator
from pydantic.alias_generators import to_camel

from fairbuddy_api.domain import limits, push
from fairbuddy_api.domain.currencies import EXPONENTS
from fairbuddy_api.domain.ids import is_id
from fairbuddy_api.domain.payment_details import check_detail
from fairbuddy_api.domain.problems import Code, InvalidValueError, Problem
from fairbuddy_api.domain.schedule import parse_date
from fairbuddy_api.domain.text import check_email, check_text
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Callable, Container, Mapping

    from pydantic_core import ErrorDetails

_MOST_PROBLEMS = 50


def _fits(is_right: Callable[[str], object], text: str) -> str:
    if not is_right(text):
        raise InvalidValueError(Code.FORMAT)
    return text


def _one_of(allowed: Container[str]) -> AfterValidator:
    return AfterValidator(partial(_fits, allowed.__contains__))


def _matches(pattern: str) -> AfterValidator:
    return AfterValidator(partial(_fits, re.compile(pattern).fullmatch))


def _read_number(text: str) -> int:
    if not re.fullmatch("[0-9]{1,15}", text):
        raise InvalidValueError(Code.TYPE)
    return int(text)


type Id = Annotated[str, AfterValidator(partial(_fits, is_id))]
type Day = Annotated[str, AfterValidator(partial(_fits, lambda text: parse_date(text) is not None))]
type Number = Annotated[int, BeforeValidator(_read_number)]
type Color = Annotated[str, _one_of(limits.COLORS)]
type Category = Annotated[str, _one_of(limits.CATEGORIES)]
type Currency = Annotated[str, _one_of(EXPONENTS)]
type GroupName = Annotated[str, AfterValidator(partial(check_text, "groupName"))]
type Name = Annotated[str, AfterValidator(partial(check_text, "name"))]
type Title = Annotated[str, AfterValidator(partial(check_text, "title"))]
type ItemName = Annotated[str, AfterValidator(partial(check_text, "itemName"))]
type Note = Annotated[str, AfterValidator(partial(check_text, "note"))]
type Email = Annotated[str, AfterValidator(check_email)]
type Emoji = Annotated[str, AfterValidator(partial(check_text, "emoji"))]


class Model(BaseModel):
    """Integers are integers, and nothing unknown gets in."""

    model_config = ConfigDict(strict=True, extra="forbid", alias_generator=to_camel)

    def data(self) -> dict[str, Any]:
        """Return the content with the names of client.ts."""
        return self.model_dump(by_alias=True)


# ---------------------------------------------------------------- me


class Profile(Model):
    """How I appear in new groups. The photo comes back with the rest, but has a route of its own to change it."""

    name: Name
    emoji: Emoji
    color: Color
    image_id: Annotated[Id | None, Field(exclude=True)] = None
    currency: Currency
    hidden: Annotated[list[Annotated[str, Field(max_length=limits.HIDDEN_KEY)]], Field(max_length=limits.HIDDEN)]


class Paypal(Model):
    """A PayPal.Me name."""

    handle: Annotated[str, AfterValidator(partial(check_detail, "handle"))]


class Bank(Model):
    """A bank account in the euro payments area."""

    name: Annotated[str, AfterValidator(partial(check_detail, "accountName"))]
    iban: Annotated[str, AfterValidator(partial(check_detail, "iban"))]
    bic: Annotated[str, AfterValidator(partial(check_detail, "bic"))] | None


class Other(Model):
    """Any other way, in words."""

    text: Annotated[str, AfterValidator(partial(check_detail, "other"))]


class PaymentDetails(Model):
    """How I get paid. None removes a method."""

    paypal: Paypal | None
    bank: Bank | None
    other: Other | None


class PushDevice(Model):
    """A browser that takes push messages, with the names that it gives to its address and keys."""

    endpoint: Annotated[str, AfterValidator(push.check_endpoint)]
    p256dh: Annotated[str, AfterValidator(partial(_fits, push.is_point)), Field(alias="p256dh")]
    auth: Annotated[str, AfterValidator(partial(_fits, push.is_secret))]
    language: Literal["en", "de"]


# ---------------------------------------------------------------- groups


class Known(Model):
    """A person of another group."""

    group_id: Id
    member_id: Id


class NewMember(Model):
    """A new spot, open unless `known` names the person behind it."""

    id: Id
    name: Name
    known: Known | None = None


class Me(Model):
    """My own spot in a new group."""

    id: Id
    name: Name


class GroupInput(Model):
    """A new group."""

    id: Id
    name: GroupName
    emoji: Emoji
    color: Color
    currency: Currency
    me: Me
    members: Annotated[list[NewMember], Field(max_length=limits.ACTIVE_MEMBERS - 1)]


class EqualDefault(Model):
    """New expenses are split equally."""

    mode: Literal["equal"]


class ValuesDefault(Model):
    """New expenses are split by these shares or basis points."""

    mode: Literal["shares", "percent"]
    values: dict[str, int]


class GroupPatch(Model):
    """New settings. What is missing stays; the defaults here are never used."""

    version: int
    name: GroupName = ""
    emoji: Emoji = ""
    color: Color = ""
    currency: Currency = ""
    default_split: Annotated[EqualDefault | ValuesDefault, Field(discriminator="mode")] = EqualDefault(mode="equal")

    def given(self) -> dict[str, Any]:
        """Return only what was sent."""
        return self.model_dump(by_alias=True, exclude_unset=True, exclude={"version"})


class LinkPatch(Model):
    """What I alone keep about a group. What is missing stays; the defaults here are never used."""

    seen: Annotated[int, Field(ge=0)] = 0
    pinned: bool = False
    archived: bool = False
    muted: bool = False

    def given(self) -> dict[str, Any]:
        """Return only what was sent."""
        return self.model_dump(by_alias=True, exclude_unset=True)


class Rename(Model):
    """A new name for a spot."""

    name: Name


class ImageRef(Model):
    """An image that has been uploaded."""

    image_id: Id


class InviteInput(Model):
    """Whether to replace the code."""

    reset: bool


class JoinInput(Model):
    """Take over an open spot, or add one."""

    claim: Id = ""
    new: Me | None = None

    @model_validator(mode="after")
    def _need_one(self) -> JoinInput:
        if bool(self.claim) == (self.new is not None):
            raise InvalidValueError(Code.REQUIRED)
        return self


class AccessInput(Model):
    """Somebody who asks for an account."""

    email: Email
    name: Name


# ---------------------------------------------------------------- entries


class Item(Model):
    """A line of a bill."""

    name: ItemName
    price: int
    units: dict[str, int]


# Without a limit, each of the many wrong lines of a long list would become a problem of its own.
type Spots = Annotated[list[str], Field(max_length=limits.SPOTS)]


class EqualSplit(Model):
    """Everybody pays the same."""

    mode: Literal["equal"]
    members: Spots


class ValuesSplit(Model):
    """Shares, basis points or amounts per member."""

    mode: Literal["shares", "percent", "exact"]
    values: dict[str, int]


class ItemsSplit(Model):
    """An itemised bill."""

    mode: Literal["items"]
    members: Spots
    items: Annotated[list[Item], Field(max_length=limits.ITEMS)]


type Split = Annotated[EqualSplit | ValuesSplit | ItemsSplit, Field(discriminator="mode")]


class EntryInput(Model):
    """What people enter."""

    kind: Literal["expense", "refund", "payment"]
    title: Title
    category: Category | None
    note: Note
    date: str
    amount: int
    currency: Currency
    rate: str | None
    base_amount: int
    payers: dict[str, int]
    split: Split
    method: Literal["paypal", "bank", "cash", "other"] | None


class NewEntry(EntryInput):
    """An entry with the id its author gave it, and the main currency of the group as they knew it."""

    id: Id
    base_currency: Currency | None = None


class EntryUpdate(EntryInput):
    """An entry that replaces a version."""

    version: int


class Import(Model):
    """Several new entries."""

    entries: Annotated[list[NewEntry], Field(min_length=1, max_length=limits.IMPORT_BATCH)]


# ---------------------------------------------------------------- rules


class Template(Model):
    """What a rule creates."""

    title: Title
    note: Note
    category: Category
    amount: int
    payers: dict[str, int]
    split: Split


class _Schedule(Model):
    every: Literal["week", "month", "year"]
    start: Day
    end: Day | None
    template: Template


class RuleInput(_Schedule):
    """A new rule."""

    id: Id
    begin: Annotated[Day, Field(alias="from")] = ""


class RuleUpdate(_Schedule):
    """A rule that replaces a version."""

    version: int
    status: Literal["active", "paused"]


# ---------------------------------------------------------------- queries


class Version(Model):
    """The version to delete."""

    version: Number


class GroupQuery(Model):
    """What to send along with a group."""

    entries: Annotated[Number, Field(ge=1, le=200)] | None = None
    known: Number | None = None
    since: Id | None = None


class EntryQuery(Model):
    """A part of the list of entries."""

    begin: Annotated[Day, Field(alias="from")] = ""
    end: Annotated[Day, Field(alias="to")] = ""
    before: Annotated[str, _matches("[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-7][0-9A-HJKMNP-TV-Z]{25}")] | None = None
    limit: Annotated[Number, Field(ge=1, le=200)] = 50


class FaceQuery(Model):
    """The photos to show, with commas in between."""

    ids: Annotated[list[Id], BeforeValidator(lambda text: text.split(",")), Field(max_length=limits.FACES)]


class ActivityQuery(Model):
    """A part of the list of activities."""

    before: Id | None = None
    limit: Annotated[Number, Field(ge=1, le=100)] = 30


# ---------------------------------------------------------------- reading


_CODES = {
    "missing": Code.REQUIRED,
    "union_tag_not_found": Code.REQUIRED,
    "union_tag_invalid": Code.FORMAT,
    "literal_error": Code.FORMAT,
    "extra_forbidden": Code.UNKNOWN_FIELD,
    "too_long": Code.LENGTH,
    "too_short": Code.LENGTH,
    "string_too_long": Code.LENGTH,
    "greater_than_equal": Code.RANGE,
    "less_than_equal": Code.RANGE,
}
_UNIONS = {"split", "defaultSplit"}
# Their keys are ids or whatever somebody sent instead, so they are not repeated.
_RECORDS = {"payers", "values", "units"}


def _code(error: ErrorDetails) -> Code:
    if error["type"] == "value_error":
        return error["ctx"]["error"].code
    if error["type"] == "literal_error" and not isinstance(error["input"], str):
        return Code.TYPE
    return _CODES.get(error["type"], Code.TYPE)


def _path(location: tuple[int | str, ...]) -> str:
    parts: list[str] = []
    for before, part in pairwise(("", *location)):
        if before in _RECORDS:
            break
        # Pydantic puts the name of the chosen variant behind the field.
        if before not in _UNIONS:
            parts.append(str(part))
    return ".".join(parts)


def _refuse(error: ValidationError) -> ApiError:
    details = error.errors(include_url=False)
    if details[0]["type"] == "json_invalid":
        return ApiError(Refusal.BAD_JSON)
    return ApiError(Refusal.INVALID, [Problem(_path(found["loc"]), _code(found)) for found in details[:_MOST_PROBLEMS]])


def read_body[M: Model](model: type[M], body: bytes) -> M:
    """Read the body of a request, or answer 400 or 422."""
    try:
        return model.model_validate_json(body)
    except ValidationError as error:
        raise _refuse(error) from None


def read_query[M: Model](model: type[M], query: Mapping[str, str]) -> M:
    """Read the parameters behind the question mark, or answer 422."""
    try:
        return model.model_validate(query)
    except ValidationError as error:
        raise _refuse(error) from None
