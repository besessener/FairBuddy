"""Photos of receipts and groups."""
# ruff: noqa: PLR2004

from urllib.parse import parse_qs, urlsplit

import pytest
from fairbuddy_api import images, store

from services.api.local import BUCKET, cloud

from .conftest import draw_jpeg


def key_of(url):
    parts = urlsplit(url)
    assert parts.hostname == f"{BUCKET}.s3.eu-central-1.amazonaws.com"
    return parts.path, parse_qs(parts.query)


def test_where_the_browser_uploads(world, team):
    wanted = team.owner.post(f"{team.path}/images")
    upload = wanted["upload"]
    assert urlsplit(upload["url"]).hostname == f"{BUCKET}.s3.eu-central-1.amazonaws.com"
    assert upload["fields"]["key"] == f"pending/{team.id}/{wanted['imageId']}.jpg"
    assert upload["fields"]["Content-Type"] == "image/jpeg"
    assert {"policy", "x-amz-signature", "x-amz-credential"} <= upload["fields"].keys()
    assert world.images() == []


def test_the_form_takes_one_small_jpeg(team, monkeypatch):
    seen = {}

    def sign(_: object, bucket: str, key: str, **options: object) -> dict[str, object]:
        seen.update(options, bucket=bucket, key=key)
        return {"url": "https://example.com", "fields": {}}

    monkeypatch.setattr(type(images.client()), "generate_presigned_post", sign)
    team.owner.post(f"{team.path}/images")
    assert seen["Conditions"] == [{"Content-Type": "image/jpeg"}, ["content-length-range", 1, 1_048_576]]
    assert seen["ExpiresIn"] == 300


def test_a_receipt(world, team):
    ben = team.join("Ben")
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}/image"
    first = world.upload(team.id, world.id("FMAG"))
    result = ben.put(path, {"imageId": first})
    assert (result["entry"]["imageId"], result["entry"]["version"]) == (first, 1)
    assert result["entry"]["updatedBy"] is None
    assert f"images/{team.id}/{first}.jpg" in world.images()
    stored = cloud.s3.head_object(Bucket=BUCKET, Key=f"images/{team.id}/{first}.jpg")
    assert (stored["ContentType"], stored["CacheControl"]) == ("image/jpeg", "no-store")
    before = world.dump()
    assert ben.put(path, {"imageId": first}) == result
    assert world.dump() == before

    shown = ben.get(f"{team.path}/images/{first}")
    where, query = key_of(shown["url"])
    assert where == f"/images/{team.id}/{first}.jpg"
    assert query["X-Amz-Expires"] == ["3600"]
    # Also for receipts from before S3 kept this with them.
    assert query["response-cache-control"] == ["no-store"]
    assert shown["expiresAt"] == "2026-06-15T13:00:00Z"

    second = world.upload(team.id, world.id("FMAG"))
    team.owner.put(path, {"imageId": second})
    assert f"images/{team.id}/{first}.jpg" not in world.images()
    assert f"images/{team.id}/{second}.jpg" in world.images()
    assert team.owner.delete(path)["entry"]["imageId"] is None
    assert not [key for key in world.images() if key.startswith("images/")]
    before = world.dump()
    team.owner.delete(path)
    assert world.dump() == before
    assert team.activity()[-3:] == ["entry.image"] * 3


def test_the_photo_of_a_group(world, team):
    image = world.upload(team.id, world.id("FMAG"))
    group = team.owner.put(f"{team.path}/image", {"imageId": image})
    assert (group["imageId"], group["version"]) == (image, 2)
    assert key_of(group["imageUrl"])[0] == f"/images/{team.id}/{image}.jpg"
    assert team.owner.get("/home")["groups"][0]["imageId"] == image
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert (record["type"], record["changes"]) == ("group.updated", [{"field": "image", "from": None, "to": None}])
    before = world.dump()
    assert team.owner.put(f"{team.path}/image", {"imageId": image})["version"] == group["version"]
    assert world.dump() == before
    group = team.owner.delete(f"{team.path}/image")
    assert (group["imageId"], group["imageUrl"], group["version"]) == (None, None, 3)
    assert not [key for key in world.images() if key.startswith("images/")]


def test_a_lost_answer(world, team, monkeypatch):
    """The upload can expire before the request comes again, but the copy is there."""
    entry = team.add()
    image = world.upload(team.id, world.id("FMAG"))
    path = f"{team.path}/entries/{entry['id']}/image"

    def fail(_: object) -> None:
        raise store.ChangedError

    with monkeypatch.context() as patch:
        patch.setattr(store, "transact", fail)
        assert team.owner.call("PUT", path, {"imageId": image}).code == "busy"
    cloud.s3.delete_object(Bucket=BUCKET, Key=f"pending/{team.id}/{image}.jpg")
    assert team.owner.put(path, {"imageId": image})["entry"]["imageId"] == image


def test_only_one_thing_shows_an_image(world, team):
    """Otherwise it would disappear from one when the other gets a new one."""
    first, second = (f"{team.path}/entries/{team.add()['id']}/image" for _ in range(2))
    group = f"{team.path}/image"
    image = world.upload(team.id, world.id("FMAG"))
    team.owner.put(first, {"imageId": image})
    before = world.dump()
    for path in (second, group):
        answer = team.owner.call("PUT", path, {"imageId": image})
        assert (answer.status, answer.code) == (409, "image_missing")
    assert world.dump() == before
    team.owner.delete(second)
    assert f"images/{team.id}/{image}.jpg" in world.images()
    shown = world.upload(team.id, world.id("FMAG"))
    team.owner.put(group, {"imageId": shown})
    assert team.owner.call("PUT", first, {"imageId": shown}).code == "image_missing"


@pytest.mark.parametrize(
    ("of", "content"),
    [
        ("group", b"<svg onload=alert(1)>"),
        ("group", b"\x89PNG\r\n"),
        ("group", b"\xff\xd8"),
        ("group", b"\xff"),
        ("group", b"\xff\xd8\xff photo"),
        ("group", draw_jpeg(513, 1)),
        ("group", draw_jpeg(1, 513)),
        ("entry", b"\xff\xd8\xff photo"),
        ("entry", draw_jpeg(1601, 1)),
        ("entry", draw_jpeg(1, 1601)),
    ],
)
def test_only_a_jpeg_that_is_not_too_large(world, team, of, content):
    path = f"{team.path}/image" if of == "group" else f"{team.path}/entries/{team.add()['id']}/image"
    image = world.upload(team.id, world.id("FMAG"), content)
    before = world.dump()
    answer = team.owner.call("PUT", path, {"imageId": image})
    assert (answer.status, answer.fields) == (422, {"imageId": "format"})
    assert world.dump() == before
    assert len(world.images()) == 1


def test_every_size_that_the_site_makes(world, team):
    group = world.upload(team.id, world.id("FMAG"), draw_jpeg(512, 512))
    assert team.owner.put(f"{team.path}/image", {"imageId": group})["imageId"] == group
    receipt = world.upload(team.id, world.id("FMAG"), draw_jpeg(1600, 1600))
    path = f"{team.path}/entries/{team.add()['id']}/image"
    assert team.owner.put(path, {"imageId": receipt})["entry"]["imageId"] == receipt


def test_an_upload_of_another_group(world, team):
    other = world.group(team.owner)
    image = world.upload(other.id, world.id("FMAG"))
    other.owner.put(f"{other.path}/image", {"imageId": image})
    answer = team.owner.call("PUT", f"{team.path}/image", {"imageId": image})
    assert (answer.status, answer.code) == (409, "image_missing")
    assert team.id in team.owner.get(f"{team.path}/images/{image}")["url"]
    assert other.id not in team.owner.get(f"{team.path}/images/{image}")["url"]


def test_when_the_store_fails(world, team, monkeypatch):
    monkeypatch.setattr("fairbuddy_api.images._BUCKET", "a-bucket-that-does-not-exist")
    assert team.owner.call("PUT", f"{team.path}/image", {"imageId": world.id("FMAG")}).status == 500
