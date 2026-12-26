"""Sending one push message: encrypted for its browser (RFC 8188 and 8291), signed with our own key (RFC 8292)."""

import json
import os
from http.client import HTTPSConnection
from threading import Lock
from typing import TYPE_CHECKING, cast

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat, load_pem_private_key

from fairbuddy_api import clock
from fairbuddy_api.domain import push

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Mapping

_CURVE = ec.SECP256R1()
_RECORD_BYTES = 4096
_LAST_RECORD = b"\x02"
_TIMEOUT_S = 3
_DAY_S = 86_400
# At most a day is allowed, and Apple refuses senders who sign anew more than once an hour.
_TOKEN_S = _DAY_S // 2
_RENEW_S = 3600


def _point(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


_key = cast("ec.EllipticCurvePrivateKey", load_pem_private_key(os.environ["PUSH_KEY"].encode(), None))
PUBLIC_KEY = push.encode(_point(_key))
_SITE_URL = os.environ["SITE_URL"]

_tokens: dict[str, tuple[str, int]] = {}
_lock = Lock()


class UnusableError(Exception):
    """No message can ever be sent to this browser: its address or its key is wrong."""


def _derive(secret: bytes, salt: bytes, info: bytes, size: int) -> bytes:
    return HKDF(hashes.SHA256(), size, salt, info).derive(secret)


def seal(text: bytes, p256dh: bytes, auth: bytes, sender: ec.EllipticCurvePrivateKey, salt: bytes) -> bytes:
    """Encrypt a text so that only the browser with this key can read it. Sender and salt are new for every message."""
    mine = _point(sender)
    shared = sender.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(_CURVE, p256dh))
    secret = _derive(shared, auth, b"WebPush: info\0" + p256dh + mine, 32)
    key = _derive(secret, salt, b"Content-Encoding: aes128gcm\0", 16)
    nonce = _derive(secret, salt, b"Content-Encoding: nonce\0", 12)
    head = salt + _RECORD_BYTES.to_bytes(4) + bytes([len(mine)]) + mine
    return head + AESGCM(key).encrypt(nonce, text + _LAST_RECORD, None)


def _sign(claims: Mapping[str, object]) -> str:
    """Return a JSON web token."""
    parts = ({"typ": "JWT", "alg": "ES256"}, claims)
    text = ".".join(push.encode(json.dumps(part, separators=(",", ":")).encode()) for part in parts)
    r, s = decode_dss_signature(_key.sign(text.encode(), ec.ECDSA(hashes.SHA256())))
    return f"{text}.{push.encode(r.to_bytes(32) + s.to_bytes(32))}"


def _token(origin: str) -> str:
    """Return the proof for one push service that we are the sender whom the browser has allowed."""
    now = clock.now_ms() // 1000
    with _lock:
        token, ends = _tokens.get(origin, ("", 0))
        if ends - now < _RENEW_S:
            ends = now + _TOKEN_S
            token = _sign({"aud": origin, "exp": ends, "sub": _SITE_URL})
            _tokens[origin] = token, ends
    return token


def send(device: Mapping[str, str], text: bytes) -> int:
    """Send a message once and return the status that the push service answers."""
    try:
        endpoint = push.check_endpoint(device["endpoint"])
        keys = push.decode(device["p256dh"]), push.decode(device["auth"])
        body = seal(text, *keys, ec.generate_private_key(_CURVE), os.urandom(16))
    except ValueError as error:
        raise UnusableError from error
    host = push.host_of(endpoint)
    origin = f"https://{host}"
    headers = {
        "Authorization": f"vapid t={_token(origin)}, k={PUBLIC_KEY}",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        # No "Topic": the same one for all members would tell the push services who shares a group.
        "TTL": str(_DAY_S),
        "Urgency": "normal",
    }
    # The rule means Python before 3.4.3. Since then it checks the certificate and the name.
    connection = HTTPSConnection(host, timeout=_TIMEOUT_S)  # nosemgrep: httpsconnection-detected
    try:
        connection.request("POST", endpoint.removeprefix(origin), body, headers)
        return connection.getresponse().status
    finally:
        connection.close()
