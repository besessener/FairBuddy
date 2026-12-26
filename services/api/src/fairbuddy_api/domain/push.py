"""Where browsers may let us send push messages, and with which keys."""

import base64
import re
from urllib.parse import urlsplit, urlunsplit

from fairbuddy_api.domain.problems import Code, InvalidValueError

# Printable ASCII without space, quote, backslash and "#". `urlsplit` drops line feeds and the like without a word, and
# others are read in different ways: then the host we have checked is not the one we send to.
_ADDRESS = re.compile(r"[!$-\[\]-~]{1,1024}")
# Neither a user nor a port, and no dot at the end.
_HOST = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)+")
# As many characters of base64url as 65 and 16 bytes need.
_POINT = re.compile("[A-Za-z0-9_-]{87}")
_SECRET = re.compile("[A-Za-z0-9_-]{22}")
_SERVICES = {"fcm.googleapis.com", "updates.push.services.mozilla.com"}
_FAMILIES = (".push.apple.com", ".notify.windows.com")
_UNCOMPRESSED = 4


def check_endpoint(text: str) -> str:
    """Return the address of a push service, put together again from what was checked."""
    try:
        parts = urlsplit(text if _ADDRESS.fullmatch(text) else "")
    except ValueError:
        raise InvalidValueError(Code.FORMAT) from None
    host = parts.netloc.lower()
    if parts.scheme != "https" or not _HOST.fullmatch(host):
        raise InvalidValueError(Code.FORMAT)
    return urlunsplit(("https", host, parts.path or "/", parts.query, ""))


def host_of(endpoint: str) -> str:
    """Return the host of a checked address."""
    return urlsplit(endpoint).netloc


def is_push_service(host: str) -> bool:
    """Tell whether a host belongs to a browser we know. Any other could be a service inside of our own network."""
    return host in _SERVICES or host.endswith(_FAMILIES)


def decode(text: str) -> bytes:
    """Read base64url without padding."""
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def encode(content: bytes) -> str:
    """Write base64url without padding."""
    return base64.urlsafe_b64encode(content).decode().rstrip("=")


def is_point(text: str) -> bool:
    """Tell whether text looks like the public key of a browser. Only the sender can tell if it is on the curve."""
    return _POINT.fullmatch(text) is not None and decode(text)[0] == _UNCOMPRESSED


def is_secret(text: str) -> bool:
    """Tell whether text is the secret that a browser shares with us."""
    return _SECRET.fullmatch(text) is not None
