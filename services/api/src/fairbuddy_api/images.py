"""Photos in S3. The browser sends and loads them directly, with addresses that are signed here.

Each group and each person has a folder. That of a group is its id.
"""

import os
from functools import cache
from typing import TYPE_CHECKING, Any

from botocore.exceptions import ClientError

from fairbuddy_api import aws, clock
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.ids import new_id, person_id
from fairbuddy_api.domain.jpeg import read_size
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Mapping, Sequence

_BUCKET = os.environ["IMAGES_BUCKET"]
_TYPE = "image/jpeg"
_UPLOAD_SECONDS = 300
_VIEW_SECONDS = 3600
# Whose a picture is. That of a receipt belongs to the id of its entry.
FACE = "face"
GROUP = "group"
_SIDES = {FACE: limits.FACE_SIDE, GROUP: limits.GROUP_SIDE}


@cache
def client() -> Any:  # noqa: ANN401
    """Return the client, made on first use: most requests need no images.

    Without this configuration uploads are signed for the global host, which answers with a redirect.
    """
    return aws.client("s3", read_timeout=3, signature_version="s3v4", s3={"addressing_style": "virtual"})


def face_folder(user: str) -> str:
    """Return the folder for the photos of a person. Others see it in addresses, so it does not name the account."""
    return f"face-{person_id('face', user)}"


def _uploaded(folder: str, image_id: str) -> str:
    return f"pending/{folder}/{image_id}.jpg"


def _kept(folder: str, image_id: str) -> str:
    return f"images/{folder}/{image_id}.jpg"


def request_upload(folder: str, most: int = limits.IMAGE_BYTES) -> dict[str, Any]:
    """Return a new image id and a form that takes one JPEG of at most so many bytes for 5 minutes."""
    image_id = new_id(clock.now_ms())
    upload = client().generate_presigned_post(
        _BUCKET,
        _uploaded(folder, image_id),
        Fields={"Content-Type": _TYPE},
        Conditions=[{"Content-Type": _TYPE}, ["content-length-range", 1, most]],
        ExpiresIn=_UPLOAD_SECONDS,
    )
    return {"imageId": image_id, "upload": upload}


def url(folder: str, image_id: str) -> str:
    """Return an address that shows an image for one hour. The folder is part of the key, so no other one can match."""
    params = {"Bucket": _BUCKET, "Key": _kept(folder, image_id)}
    return client().generate_presigned_url("get_object", Params=params, ExpiresIn=_VIEW_SECONDS)


def _expiry() -> str:
    return clock.iso(clock.now_ms() + _VIEW_SECONDS * 1000)


def view(folder: str, image_id: str) -> dict[str, str]:
    """Return the address and until when it works."""
    return {"url": url(folder, image_id), "expiresAt": _expiry()}


def view_faces(owners: Mapping[str, str]) -> dict[str, Any]:
    """Return the addresses of photos of people, given whose they are."""
    return {"urls": {i: url(face_folder(user), i) for i, user in owners.items()}, "expiresAt": _expiry()}


def _read(key: str, most: int) -> tuple[bytes, dict[str, Any]] | None:
    """Return the first bytes of an object and what S3 tells about it, or None when there is none."""
    try:
        found = client().get_object(Bucket=_BUCKET, Key=key, Range=f"bytes=0-{most - 1}")
        return found["Body"].read(), found
    except ClientError as error:
        if error.response["Error"]["Code"] == "NoSuchKey":
            return None
        raise


def _is_small(jpeg: bytes, most: int) -> bool:
    size = read_size(jpeg)
    return size is not None and all(1 <= side <= most for side in size)


def keep(folder: str, image_id: str, owner: str) -> None:
    """Check an upload and copy it to where it stays. Repeating this does no harm.

    Only one thing can show an image, because the image goes when that thing gets another one. Its sides are limited
    because 64 kB can hold a picture that needs gigabytes of memory, on the start page of everybody in the group.
    """
    if kept := _read(_kept(folder, image_id), 1):
        _, about = kept
        if about["Metadata"].get("owner") != owner:
            raise ApiError(Refusal.IMAGE_MISSING)
        return
    upload = _read(_uploaded(folder, image_id), limits.FACE_BYTES)
    if upload is None:
        raise ApiError(Refusal.IMAGE_MISSING)
    start, about = upload
    if not _is_small(start, _SIDES.get(owner, limits.RECEIPT_SIDE)):
        raise ApiError(Refusal.INVALID, [Problem("imageId", Code.FORMAT)])
    client().copy_object(
        Bucket=_BUCKET,
        CopySource={"Bucket": _BUCKET, "Key": _uploaded(folder, image_id)},
        # The form works more than once, so another file can be there by now.
        CopySourceIfMatch=about["ETag"],
        Key=_kept(folder, image_id),
        MetadataDirective="REPLACE",
        Metadata={"owner": owner},
        ContentType=_TYPE,
        # The site keeps a face by its id until somebody signs out. The browser would keep it longer.
        CacheControl="no-store" if owner == FACE else f"private, max-age={_VIEW_SECONDS}",
    )


def _list(prefix: str) -> list[str]:
    """Return keys, at most 1000."""
    return [image["Key"] for image in client().list_objects_v2(Bucket=_BUCKET, Prefix=prefix).get("Contents", [])]


def _delete(keys: Sequence[str]) -> None:
    client().delete_objects(Bucket=_BUCKET, Delete={"Objects": [{"Key": key} for key in keys], "Quiet": True})


def find(folder: str) -> set[str]:
    """Return the ids of the images in a folder that were kept."""
    return {key.rpartition("/")[2].removesuffix(".jpg") for key in _list(f"images/{folder}/")}


def delete(folder: str, *image_ids: str | None) -> None:
    """Delete images that nothing shows any more, if there are any."""
    if keys := [_kept(folder, image_id) for image_id in image_ids if image_id]:
        _delete(keys)


def delete_all(folder: str) -> None:
    """Delete every image of a group or a person, also uploads that were never used."""
    for prefix in ("images", "pending"):
        while keys := _list(f"{prefix}/{folder}/"):
            _delete(keys)
