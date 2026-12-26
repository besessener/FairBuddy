"""One push message: the example of RFC 8291, what a browser decrypts, and what a push service gets."""
# ruff: noqa: PLR2004

import json
import os
from types import SimpleNamespace

import pytest
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fairbuddy_api import webpush
from fairbuddy_api.domain.push import decode, encode

from .conftest import NOON

NOW = NOON // 1000
HOST = "wns2-par02p.notify.windows.com"
# https://www.rfc-editor.org/rfc/rfc8291#section-5
EXAMPLE = {
    "text": "When I grow up, I want to be a watermelon",
    "auth": "BTBZMqHH6r4Tts7J_aSIgg",
    "browser": "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
    "p256dh": "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "sender": "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    "salt": "DGv6ra1nlYgDCS1FRnbzlw",
    "body": "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK"
    "6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
}


def read_key(text):
    return ec.derive_private_key(int.from_bytes(decode(text)), ec.SECP256R1())


def point(key):
    return key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


def decrypt(body, browser, auth):
    """Do what a browser does."""
    salt, size, length = body[:16], int.from_bytes(body[16:20]), body[20]
    sender, content = body[21 : 21 + length], body[21 + length :]
    assert (size, length) == (4096, 65)
    shared = browser.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), sender))
    info = b"WebPush: info\0" + point(browser) + sender
    secret = HKDF(hashes.SHA256(), 32, auth, info).derive(shared)
    key = HKDF(hashes.SHA256(), 16, salt, b"Content-Encoding: aes128gcm\0").derive(secret)
    nonce = HKDF(hashes.SHA256(), 12, salt, b"Content-Encoding: nonce\0").derive(secret)
    text = AESGCM(key).decrypt(nonce, content, None)
    assert text[-1:] == b"\x02"
    return text[:-1]


@pytest.fixture
def browser():
    key = ec.generate_private_key(ec.SECP256R1())
    auth = os.urandom(16)
    device = {"endpoint": f"https://{HOST}/w/?token=a%2fb", "p256dh": encode(point(key)), "auth": encode(auth)}
    return SimpleNamespace(key=key, auth=auth, device=device)


@pytest.fixture
def service(world, monkeypatch):  # noqa: ARG001
    """Return the requests that a push service got, and the status it answers."""
    got = SimpleNamespace(status=201, requests=[], closed=0, failure=None)

    class Connection:
        def __init__(self, host, timeout):
            self.about = host, timeout

        def request(self, method, path, body, headers):
            got.requests.append(SimpleNamespace(about=self.about, line=(method, path), body=body, headers=headers))
            if got.failure:
                raise got.failure

        def getresponse(self):
            return SimpleNamespace(status=got.status)

        def close(self):
            got.closed += 1

    monkeypatch.setattr(webpush, "HTTPSConnection", Connection)
    monkeypatch.setattr(webpush, "_tokens", {})
    return got


def token_of(request):
    scheme, token, key = request.headers["Authorization"].replace(", ", " ").split(" ")
    assert (scheme, key) == ("vapid", f"k={webpush.PUBLIC_KEY}")
    return token.removeprefix("t=")


def read_claims(token):
    """Check the signature and return the claims."""
    head, claims, signature = token.split(".")
    assert json.loads(decode(head)) == {"typ": "JWT", "alg": "ES256"}
    raw = decode(signature)
    assert len(raw) == 64
    key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), decode(webpush.PUBLIC_KEY))
    der = encode_dss_signature(int.from_bytes(raw[:32]), int.from_bytes(raw[32:]))
    key.verify(der, f"{head}.{claims}".encode(), ec.ECDSA(hashes.SHA256()))
    with pytest.raises(InvalidSignature):
        key.verify(der, b"another", ec.ECDSA(hashes.SHA256()))
    return json.loads(decode(claims))


def test_the_example_of_the_standard():
    keys = decode(EXAMPLE["p256dh"]), decode(EXAMPLE["auth"])
    body = webpush.seal(EXAMPLE["text"].encode(), *keys, read_key(EXAMPLE["sender"]), decode(EXAMPLE["salt"]))
    assert encode(body) == EXAMPLE["body"]
    assert decrypt(body, read_key(EXAMPLE["browser"]), keys[1]).decode() == EXAMPLE["text"]


def test_our_public_key_is_the_one_that_browsers_get():
    assert os.environ["PUSH_PUBLIC_KEY"] == webpush.PUBLIC_KEY


def test_what_a_push_service_gets(browser, service):
    assert webpush.send(browser.device, "Ü".encode()) == 201
    assert webpush.send(browser.device, "Ü".encode()) == 201
    first, second = service.requests
    assert (first.about, first.line) == ((HOST, 3), ("POST", "/w/?token=a%2fb"))
    assert first.headers == {
        "Authorization": first.headers["Authorization"],
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        "TTL": "86400",
        "Urgency": "normal",
    }
    assert read_claims(token_of(first)) == {
        "aud": f"https://{HOST}",
        "exp": NOW + 43_200,
        "sub": "http://localhost:4173/FairBuddy",
    }
    for request in (first, second):
        assert decrypt(request.body, browser.key, browser.auth).decode() == "Ü"
    # Neither the salt nor the key of the sender may ever be used twice.
    assert first.body[:16] != second.body[:16]
    assert first.body[21:86] != second.body[21:86]
    assert service.closed == 2


def test_a_token_is_used_for_eleven_hours_and_for_one_service(world, browser, service):
    other = {**browser.device, "endpoint": "https://web.push.apple.com/Q"}

    def token(device):
        webpush.send(device, b"x")
        return token_of(service.requests[-1])

    first, others = token(browser.device), token(other)
    assert read_claims(others)["aud"] == "https://web.push.apple.com"
    world.ms += 11 * 3_600_000
    assert (token(browser.device), token(other)) == (first, others)
    world.ms += 1000
    renewed = token(browser.device)
    assert read_claims(renewed)["exp"] == NOW + 11 * 3600 + 1 + 43_200
    assert token(browser.device) == renewed


def test_whatever_a_service_answers_is_passed_on(browser, service):
    service.status = 410
    assert webpush.send(browser.device, b"x") == 410
    service.failure = TimeoutError()
    with pytest.raises(TimeoutError):
        webpush.send(browser.device, b"x")
    assert service.closed == len(service.requests) == 2


@pytest.mark.parametrize(
    "changes",
    [
        {"endpoint": f"https://{HOST}/a b"},
        {"endpoint": f"https://{HOST}/é"},
        {"p256dh": encode(b"\x04" + bytes(64))},
        {"p256dh": "é"},
        {"auth": "A"},
    ],
)
def test_browsers_that_nobody_can_reach(browser, service, changes):
    with pytest.raises(webpush.UnusableError):
        webpush.send({**browser.device, **changes}, b"x")
    assert service.requests == []
