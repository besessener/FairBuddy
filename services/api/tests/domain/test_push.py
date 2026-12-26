"""Addresses and keys that browsers send for push messages."""

import pytest
from fairbuddy_api.domain import push
from fairbuddy_api.domain.problems import Code, InvalidValueError

FCM = "https://fcm.googleapis.com/fcm/send/abc:APA91_-"
POINT = push.encode(b"\x04" + bytes(range(64)))


@pytest.mark.parametrize(
    ("given", "kept"),
    [
        (FCM, FCM),
        (
            "https://updates.push.services.mozilla.com/wpush/v2/gAAA=",
            "https://updates.push.services.mozilla.com/wpush/v2/gAAA=",
        ),
        (
            "https://wns2-par02p.notify.windows.com/w/?token=BQ%2fx&a=~!",
            "https://wns2-par02p.notify.windows.com/w/?token=BQ%2fx&a=~!",
        ),
        ("HTTPS://Web.Push.Apple.com/Q", "https://web.push.apple.com/Q"),
        ("https://a.b", "https://a.b/"),
        ("https://a.b?x", "https://a.b/?x"),
        ("https://a.b/" + "x" * 1012, "https://a.b/" + "x" * 1012),
    ],
)
def test_addresses(given, kept):
    assert push.check_endpoint(given) == kept


@pytest.mark.parametrize(
    "text",
    [
        "",
        "fcm.googleapis.com/x",
        "//fcm.googleapis.com/x",
        "http://fcm.googleapis.com/x",
        "file:///etc/passwd",
        "https:///x",
        "https://localhost/x",
        "https://me@fcm.googleapis.com/x",
        "https://me:pw@fcm.googleapis.com/x",
        "https://fcm.googleapis.com:443/x",
        "https://fcm.googleapis.com:/x",
        "https://fcm.googleapis.com:x/x",
        "https://fcm.googleapis.com./x",
        "https://.fcm.googleapis.com/x",
        "https://fcm..com/x",
        "https://[::1]/x",
        "https://[::1/x",
        "https://fcm_x.googleapis.com/x",
        "https://fcm.googleapis.com/x#y",
        "https://fcm.googleapis.com/x#",
        "https://evil.example#.push.apple.com/x",
        "https://fcm.googleapis.com\\@evil.example/x",
        "https://fcm.googleapis.com/x y",
        " https://fcm.googleapis.com/x",
        "https://fcm.googleapis.com/x\n",
        "https://fcm.google\tapis.com/x",
        'https://fcm.googleapis.com/"',
        "https://fcm.googleapis.com/\x7f",
        "https://fcm.googleapis.com/é",
        "https://fcm.googleapis.cöm/x",
        "https://a.b/" + "x" * 1013,
    ],
)
def test_wrong_addresses(text):
    with pytest.raises(InvalidValueError) as refused:
        push.check_endpoint(text)
    assert refused.value.code is Code.FORMAT


def test_only_the_services_of_browsers():
    for host in (
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
        "wns2-par02p.notify.windows.com",
    ):
        assert push.is_push_service(host)
        assert push.host_of(f"https://{host}/x?y=https://z") == host
    for host in (
        "googleapis.com",
        "x.fcm.googleapis.com",
        "xfcm.googleapis.com",
        "push.services.mozilla.com",
        "push.apple.com",
        "webpush.apple.com",
        "notify.windows.com",
        "web.push.apple.com.evil.example",
        "evilnotify.windows.com",
    ):
        assert not push.is_push_service(host)


def test_keys():
    assert push.decode(POINT) == b"\x04" + bytes(range(64))
    assert push.encode(b"\xfb\xff") == "-_8"
    assert push.is_point(POINT)
    assert push.is_point(push.encode(b"\x04" + b"\xff" * 64))
    for text in ("", POINT[:-1], POINT + "A", POINT[:-1] + "+", POINT + "=", push.encode(b"\x03" + bytes(64))):
        assert not push.is_point(text)
    assert push.encode(b"\x05" + bytes(64))[0] == POINT[0]
    assert not push.is_point(push.encode(b"\x05" + bytes(64)))


def test_secrets():
    secret = push.encode(b"\xff" * 16)
    assert push.is_secret(secret)
    for text in ("", secret[:-1], secret + "A", secret[:-1] + "/", secret + "=="):
        assert not push.is_secret(text)
