"""Photos of people."""
# ruff: noqa: PLR2004

from urllib.parse import urlsplit

import pytest
from botocore.exceptions import ClientError
from fairbuddy_api import images, store
from fairbuddy_api.errors import ApiError, Refusal

from services.api.local import BUCKET, cloud

from .conftest import draw_jpeg

JPEG = draw_jpeg()


def show(world, person):
    """Give somebody a photo and return its id."""
    image = world.upload_face(person)
    assert person.put("/me/image", {"imageId": image})["imageId"] == image
    return image


def kept(world):
    return [key for key in world.images() if key.startswith("images/")]


def key(person, image):
    return f"images/{images.face_folder(person.user)}/{image}.jpg"


def test_where_the_browser_uploads(world, monkeypatch):
    seen = {}

    def sign(_: object, bucket: str, key: str, **options: object) -> dict[str, object]:
        seen.update(options, bucket=bucket, key=key)
        return {"url": "https://example.com", "fields": {}}

    monkeypatch.setattr(type(images.client()), "generate_presigned_post", sign)
    ada = world.account("Ada")  # A new profile can start with a photo.
    wanted = ada.post("/me/images")
    assert seen["Conditions"] == [{"Content-Type": "image/jpeg"}, ["content-length-range", 1, 65_536]]
    assert (seen["bucket"], seen["ExpiresIn"]) == (BUCKET, 300)
    folder, name = seen["key"].removeprefix("pending/face-").split("/")
    assert (len(folder), name) == (16, f"{wanted['imageId']}.jpg")
    assert folder not in images.face_folder(world.account("Ben").user)


def test_a_photo_shows_in_every_group(world, team):
    ben = team.join("Ben")
    other = world.group(ben)
    records = team.activity()
    image = show(world, ben)
    assert ben.get("/home")["profile"]["imageId"] == image
    assert (team.member("Ben")["imageId"], team.member("Ben")["emoji"]) == (image, "🦊")
    assert (team.member("Ada")["imageId"], team.member("Mia")["imageId"]) == (None, None)
    assert other.read()["members"][0]["imageId"] == image
    assert team.activity() == records
    assert kept(world) == [key(ben, image)]
    stored = cloud.s3.head_object(Bucket=BUCKET, Key=key(ben, image))
    assert (stored["ContentType"], stored["CacheControl"]) == ("image/jpeg", "no-store")

    before = world.dump()
    assert ben.put("/me/image", {"imageId": image})["imageId"] == image
    assert world.dump() == before

    second = show(world, ben)
    assert team.member("Ben")["imageId"] == second
    assert kept(world) == [key(ben, second)]

    assert ben.delete("/me/image")["imageId"] is None
    assert (team.member("Ben")["imageId"], team.member("Ben")["emoji"]) == (None, "🦊")
    assert kept(world) == []
    before = world.dump()
    assert ben.delete("/me/image")["imageId"] is None
    assert world.dump() == before


def test_the_rest_of_the_profile_leaves_the_photo_alone(world, team):
    """Older versions of the site do not send it, others send what they saw last."""
    image = show(world, team.owner)
    mine = team.owner.get("/home")["profile"]
    team.owner.put("/me", {**mine, "imageId": world.id("FMAG"), "emoji": "🐻"})
    del mine["imageId"]
    assert team.owner.put("/me", {**mine, "emoji": "🐼"})["imageId"] == image
    assert (team.member("Ada")["imageId"], team.member("Ada")["emoji"]) == (image, "🐼")
    assert kept(world) == [key(team.owner, image)]


def test_data_from_before_there_were_photos(world, team):
    header = world.stored(store.header_key(team.id))
    for spot in header["data"]["members"].values():
        del spot["imageId"]
    store.transact([store.put_item(header)])
    ben = team.join("Ben")
    assert ben.get("/home")["profile"]["imageId"] is None
    assert [member["imageId"] for member in team.read()["members"]] == [None] * 3
    assert team.owner.get("/faces", ids=world.id("FMAG"))["urls"] == {}
    other = world.group(team.owner)
    known = {"groupId": team.id, "memberId": team.spots["Ada"]}
    member = {"id": world.id("MEMB"), "name": "Ada", "known": known}
    theirs = world.group(ben)
    assert ben.post(f"{theirs.path}/members", member)["members"][-1]["imageId"] is None
    assert team.owner.call("GET", other.path).status == 200
    image = show(world, team.owner)
    assert team.member("Ada")["imageId"] == image


# ---------------------------------------------------------------- where it goes along, and where it goes away


def test_it_comes_along(world, team):
    ben = world.person("Ben")
    image = show(world, ben)
    team.join("Ben", ben)
    assert team.member("Ben")["imageId"] == image
    ben.post(f"{team.path}/members/{team.spots['Mia']}/claim", status=200)
    assert team.member("Mia")["imageId"] == image

    known = {"groupId": team.id, "memberId": team.spots["Mia"]}
    other = world.group(team.owner)
    member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
    assert other.owner.post(f"{other.path}/members", member)["members"][-1]["imageId"] == image
    ben.delete("/me/image")
    assert [member["imageId"] for member in other.read()["members"]] == [None, None]


@pytest.mark.parametrize("way", ["leaves", "is removed", "deletes the account"])
@pytest.mark.usefixtures("sign_in_deleted")
def test_it_leaves_with_the_account(world, team, way):
    ben = team.join("Ben")
    image = show(world, ben)
    team.add()  # So the spot stays.
    path = f"{team.path}/members/{team.spots['Ben']}"
    if way == "leaves":
        ben.delete(path, 204)
    elif way == "is removed":
        team.owner.delete(path)
    else:
        world.upload_face(ben)
        ben.delete("/me", 204)
        assert world.images() == []
    spot = team.member("Ben")
    assert (spot["account"], spot["emoji"], spot["imageId"]) == (False, None, None)
    assert image not in str(world.stored(store.header_key(team.id)))
    assert team.owner.get("/faces", ids=image)["urls"] == {}
    assert kept(world) == ([] if way == "deletes the account" else [key(ben, image)])


@pytest.mark.usefixtures("sign_in_deleted")
def test_nothing_stays_of_a_photo_that_met_the_deletion(world, ada):
    """The copy can arrive in the store after everything there was deleted."""
    image = world.upload_face(ada)

    def delete():
        ada.delete("/me", 204)
        cloud.s3.put_object(Bucket=BUCKET, Key=key(ada, image), Body=JPEG)

    world.meanwhile(delete)
    assert ada.call("PUT", "/me/image", {"imageId": image}).code == "account_deleted"
    other = world.person("Ben")
    theirs = show(world, other)
    world.pass_days(3)
    assert world.run({"job": "sweep"}) == {"purged": 1, "failed": 0}
    assert kept(world) == [key(other, theirs)]


def test_a_deleted_group_comes_back_with_the_faces_of_today(world, team):
    ben = team.join("Ben")
    show(world, ben)
    team.owner.delete(team.path, 204, version=team.read()["version"])
    ben.delete("/me/image")
    mine = show(world, team.owner)
    team.owner.put("/me", {**team.owner.get("/home")["profile"], "name": "Adele"})
    team.owner.post(f"{team.path}/restore", status=200)
    assert [member["imageId"] for member in team.read()["members"]] == [mine, None, None]
    assert team.member("Ada")["name"] == "Adele"


# ---------------------------------------------------------------- when something fails


def fail_from(world, number):
    """Let every write after so many fail, as when the table is throttled."""
    write, left = store.transact, [None] * number

    def transact(actions):
        if not left:
            raise ApiError(Refusal.BUSY)
        left.pop()
        write(actions)

    world.patch.setattr(store, "transact", transact)
    return lambda: world.patch.setattr(store, "transact", write)


@pytest.mark.parametrize("after", [0, 1, 2])
def test_a_first_photo_that_is_only_half_set(world, team, after):
    """It never shows to others while I am told that I have none."""
    ben = team.join("Ben")
    world.group(ben)
    image = world.upload_face(ben)
    repair = fail_from(world, after)
    assert ben.call("PUT", "/me/image", {"imageId": image}).code == "busy"
    repair()
    seen = team.member("Ben")["imageId"]
    assert seen is None or ben.get("/home")["profile"]["imageId"] == seen
    assert ben.delete("/me/image")["imageId"] is None
    assert team.member("Ben")["imageId"] is None
    assert kept(world) == []


@pytest.mark.parametrize("way", ["again", "the profile is saved", "the start page is opened"])
def test_a_removal_that_broke_off(world, team, way):
    ben = team.join("Ben")
    other = world.group(ben)
    show(world, ben)
    mine = ben.get("/home")["profile"]
    repair = fail_from(world, 2)
    assert ben.call("DELETE", "/me/image").code == "busy"
    repair()
    assert kept(world) == []
    groups = [team.read(), other.read()]
    assert sum(1 for group in groups for member in group["members"] if member["imageId"]) == 1
    if way == "again":
        ben.delete("/me/image")
    elif way == "the profile is saved":
        ben.put("/me", mine)
    else:
        ben.get("/home")
    assert team.member("Ben")["imageId"] is None
    assert other.read()["members"][0]["imageId"] is None


def test_a_photo_that_s3_did_not_delete_goes_with_the_next_try(world, team):
    ben = team.join("Ben")
    show(world, ben)

    def fail(**_: object) -> None:
        raise ClientError({"Error": {"Code": "SlowDown", "Message": ""}}, "DeleteObjects")

    with world.patch.context() as patch:
        patch.setattr(images.client(), "delete_objects", fail)
        assert ben.call("DELETE", "/me/image").code == "busy"
    assert len(kept(world)) == 1
    ben.delete("/me/image")
    assert kept(world) == []
    assert team.member("Ben")["imageId"] is None


# ---------------------------------------------------------------- at the same moment


def test_the_rest_of_the_profile_changes_meanwhile(world, team):
    image = world.upload_face(team.owner)
    mine = team.owner.get("/home")["profile"]
    write, left = store.transact, [lambda: team.owner.put("/me", {**mine, "emoji": "🐻"})]

    def last_write(actions):
        """Let the other request finish between the spots and the profile."""
        if left and "PROFILE" in str(actions[0]) and "ConditionCheck" not in str(actions[0]):
            left.pop()()
        write(actions)

    world.patch.setattr(store, "transact", last_write)
    assert team.owner.put("/me/image", {"imageId": image})["emoji"] == "🐻"
    spot = team.member("Ada")
    assert (spot["emoji"], spot["imageId"]) == ("🐻", image)


def test_two_photos_at_once(world, team):
    first, second = (world.upload_face(team.owner) for _ in range(2))
    world.meanwhile(lambda: team.owner.put("/me/image", {"imageId": second}))
    assert team.owner.put("/me/image", {"imageId": first})["imageId"] == first
    assert team.member("Ada")["imageId"] == first
    assert kept(world) == [key(team.owner, first)]


def test_a_photo_that_another_request_took_for_a_leftover(world, ada):
    """The other one looked between the copy and the write of this one, and deletes after that."""
    image = world.upload_face(ada)
    write = store.transact

    def and_delete(actions):
        write(actions)
        world.patch.setattr(store, "transact", write)
        cloud.s3.delete_object(Bucket=BUCKET, Key=key(ada, image))

    world.patch.setattr(store, "transact", and_delete)
    assert ada.put("/me/image", {"imageId": image})["imageId"] == image
    assert kept(world) == [key(ada, image)]


def test_a_newer_photo_stays_when_an_older_request_cleans_up(world, team):
    first, second = (world.upload_face(team.owner) for _ in range(2))
    find, rivals = images.find, [lambda: team.owner.put("/me/image", {"imageId": second})]

    def interrupted(folder):
        if rivals:
            rivals.pop()()
        return find(folder)

    world.patch.setattr(images, "find", interrupted)
    team.owner.put("/me/image", {"imageId": first})
    world.patch.setattr(images, "find", find)
    assert team.owner.get("/home")["profile"]["imageId"] == second
    assert team.member("Ada")["imageId"] == second
    assert kept(world) == [key(team.owner, second)]


@pytest.mark.parametrize("path", ["members", "groups"])
def test_the_photo_goes_while_somebody_adds_me(world, team, path):
    ben = team.join("Ben")
    show(world, ben)
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
    other = world.group(team.owner)
    world.meanwhile(lambda: ben.delete("/me/image"))
    if path == "members":
        team.owner.post(f"{other.path}/members", member)
    else:
        other = world.group(team.owner, members=[member])
    spot = other.read()["members"][-1]
    assert (spot["name"], spot["emoji"], spot["imageId"]) == ("Ben", "🦊", None)


def test_somebody_adds_me_while_the_photo_goes(world, team):
    ben = team.join("Ben")
    show(world, ben)
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    other = world.group(team.owner)
    member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
    world.meanwhile(lambda: team.owner.post(f"{other.path}/members", member))
    ben.delete("/me/image")
    assert [member["imageId"] for member in other.read()["members"]] == [None, None]


def test_i_leave_while_the_photo_changes(world, team):
    ben = team.join("Ben")
    image, find = world.upload_face(ben), store.batch_get
    left = [lambda: ben.delete(f"{team.path}/members/{team.spots['Ben']}", 204)]

    def interrupted(keys):
        if left and store.profile_key(ben.user) in keys and len(keys) > 1:
            left.pop()()
        return find(keys)

    world.patch.setattr(store, "batch_get", interrupted)
    assert ben.put("/me/image", {"imageId": image})["imageId"] == image
    world.patch.setattr(store, "batch_get", find)
    assert image not in str(world.stored(store.header_key(team.id)))


@pytest.mark.parametrize("way", ["join", "create"])
def test_the_photo_changes_while_i_get_into_a_group(world, team, way):
    ben = world.person("Ben")
    old, new = show(world, ben), world.upload_face(ben)
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    world.meanwhile(lambda: ben.put("/me/image", {"imageId": new}))
    if way == "join":
        ben.post(f"/invites/{code}/join", {"claim": team.spots["Ben"]}, 200)
    else:
        team = world.group(ben)
    assert [member["imageId"] for member in team.read()["members"] if member["imageId"]] == [new]
    assert key(ben, old) not in world.images()


# ---------------------------------------------------------------- what is refused


@pytest.mark.parametrize(
    "content",
    [
        b"<svg onload=alert(1)>",
        b"\x89PNG\r\n",
        b"\xff\xd8\xff photo",
        draw_jpeg(257, 1),
        draw_jpeg(1, 257),
        draw_jpeg(0),
    ],
)
def test_only_a_small_jpeg(world, ada, content):
    before = world.dump()
    answer = ada.call("PUT", "/me/image", {"imageId": world.upload_face(ada, content=content)})
    assert (answer.status, answer.fields) == (422, {"imageId": "format"})
    assert world.dump() == before
    assert kept(world) == []


@pytest.mark.parametrize("size", [(1, 1), (256, 256), (255, 256)])
def test_every_size_up_to_the_limit(world, ada, size):
    image = world.upload_face(ada, content=draw_jpeg(*size))
    assert ada.put("/me/image", {"imageId": image})["imageId"] == image


def test_what_is_copied_is_what_was_checked(world, ada, monkeypatch):
    """The form works more than once, so another file could take its place in between."""
    image = world.upload_face(ada)
    checked = cloud.s3.head_object(Bucket=BUCKET, Key=key(ada, image).replace("images/", "pending/"))["ETag"]
    seen, copy = {}, images.client().copy_object
    monkeypatch.setattr(images.client(), "copy_object", lambda **request: seen.update(request) or copy(**request))
    ada.put("/me/image", {"imageId": image})
    assert seen["CopySourceIfMatch"] == checked


def test_nobody_shows_the_photo_of_somebody_else(world, team):
    ben = team.join("Ben")
    waiting, shown = world.upload_face(team.owner), show(world, team.owner)
    of_group = world.upload(team.id, world.id("FMAG"), JPEG)
    team.owner.put(f"{team.path}/image", {"imageId": world.upload(team.id, world.id("FMAG"))})
    before, pictures = world.dump(), world.images()
    for image in (waiting, shown, of_group, world.id("FMAG")):
        answer = ben.call("PUT", "/me/image", {"imageId": image})
        assert (answer.status, answer.code) == (409, "image_missing")
    for path in (f"{team.path}/image", f"{team.path}/entries/{world.id('ENTR')}/image"):
        assert ben.call("PUT", path, {"imageId": shown}).status in {404, 409}
    ben.delete("/me/image")
    assert (world.dump(), world.images()) == (before, pictures)


def test_a_photo_needs_a_profile(world):
    eve = world.account("Eve")
    image = world.upload_face(eve)
    for answer in (eve.call("PUT", "/me/image", {"imageId": image}), eve.call("DELETE", "/me/image")):
        assert (answer.status, answer.code) == (409, "profile_required")
    assert eve.get("/faces", ids=image)["urls"] == {}


# ---------------------------------------------------------------- where the photos are


def test_who_sees_a_photo(world, team):
    ben, eve = team.join("Ben"), world.person("Eve")
    mine, theirs = show(world, team.owner), show(world, ben)
    hers = show(world, eve)
    ids = ",".join((mine, theirs, hers, world.id("FMAG"), mine))
    for person in (team.owner, ben):
        found = person.get("/faces", ids=ids)
        assert found["expiresAt"] == "2026-06-15T13:00:00Z"
        assert list(found["urls"]) == [mine, theirs]
        assert urlsplit(found["urls"][theirs]).path == "/" + key(ben, theirs)
        assert "X-Amz-Expires=3600" in found["urls"][theirs]
        assert ben.user not in str(found)
    assert list(eve.get("/faces", ids=ids)["urls"]) == [hers]
    team.owner.delete(team.path, 204, version=team.read()["version"])
    assert list(ben.get("/faces", ids=ids)["urls"]) == [theirs]


def test_groups_do_not_wait_for_signatures(world, team, monkeypatch):
    show(world, team.owner)

    def sign(*_: object) -> None:
        raise AssertionError

    monkeypatch.setattr(images, "url", sign)
    assert team.owner.get("/home")["groups"][0]["members"][0]["imageId"]
    assert team.read()


@pytest.mark.parametrize(
    ("query", "fields"),
    [
        ({}, {"ids": "required"}),
        ({"ids": ""}, {"ids.0": "format"}),
        ({"ids": "01J00000000000000000000000,x"}, {"ids.1": "format"}),
        ({"ids": ",".join(["01J00000000000000000000000"] * 101)}, {"ids": "length"}),
    ],
)
def test_what_cannot_be_asked(ada, query, fields):
    answer = ada.call("GET", "/faces", **query)
    assert (answer.status, answer.fields) == (422, fields)
    assert ada.get("/faces", ids=",".join(["01J00000000000000000000000"] * 100))["urls"] == {}


def test_a_failure_says_nothing_about_the_photo(world, ada, monkeypatch, caplog):
    image = world.upload_face(ada)

    def fail(**_: object) -> None:
        raise ClientError({"Error": {"Code": "SlowDown", "Message": ""}}, "CopyObject")

    monkeypatch.setattr(images.client(), "copy_object", fail)
    assert ada.call("PUT", "/me/image", {"imageId": image}).code == "busy"
    ours = "".join(
        str(record.__dict__) for record in caplog.records if record.name.startswith(("service", "fairbuddy"))
    )
    assert "request_failed" in ours
    assert image not in ours
    assert images.face_folder(ada.user) not in ours
