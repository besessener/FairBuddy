"""Photos in S3. The browser sends and loads them directly, with addresses that are signed here."""

import os
from functools import cache
from typing import TYPE_CHECKING, Any

from botocore.exceptions import ClientError

from fairbuddy_api import aws, clock
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.ids import new_id
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Sequence

_BUCKET = os.environ["IMAGES_BUCKET"]
_TYPE = "image/jpeg"
_FIRST_BYTES = b"\xff\xd8\xff"
_UPLOAD_SECONDS = 300
_VIEW_SECONDS = 3600


@cache
def client() -> Any:  # noqa: ANN401
    """Return the client, made on first use: most requests need no images.

    Without this configuration uploads are signed for the global host, which answers with a redirect.
    """
    return aws.client("s3", read_timeout=3, signature_version="s3v4", s3={"addressing_style": "virtual"})


def _uploaded(group_id: str, image_id: str) -> str:
    return f"pending/{group_id}/{image_id}.jpg"


def _kept(group_id: str, image_id: str) -> str:
    return f"images/{group_id}/{image_id}.jpg"


def request_upload(group_id: str) -> dict[str, Any]:
    """Return a new image id and a form that takes one JPEG of at most 1 MiB for 5 minutes."""
    image_id = new_id(clock.now_ms())
    upload = client().generate_presigned_post(
        _BUCKET,
        _uploaded(group_id, image_id),
        Fields={"Content-Type": _TYPE},
        Conditions=[{"Content-Type": _TYPE}, ["content-length-range", 1, limits.IMAGE_BYTES]],
        ExpiresIn=_UPLOAD_SECONDS,
    )
    return {"imageId": image_id, "upload": upload}


def url(group_id: str, image_id: str) -> str:
    """Return an address that shows an image for one hour. The group is part of the key, so no other one can match."""
    params = {"Bucket": _BUCKET, "Key": _kept(group_id, image_id)}
    return client().generate_presigned_url("get_object", Params=params, ExpiresIn=_VIEW_SECONDS)


def view(group_id: str, image_id: str) -> dict[str, str]:
    """Return the address and until when it works."""
    return {"url": url(group_id, image_id), "expiresAt": clock.iso(clock.now_ms() + _VIEW_SECONDS * 1000)}


def _read(key: str) -> tuple[bytes, dict[str, str]] | None:
    """Return the first bytes and the metadata of an object, or None when there is none."""
    try:
        found = client().get_object(Bucket=_BUCKET, Key=key, Range="bytes=0-2")
        return found["Body"].read(), found["Metadata"]
    except ClientError as error:
        if error.response["Error"]["Code"] == "NoSuchKey":
            return None
        raise


def keep(group_id: str, image_id: str, owner: str) -> None:
    """Check an upload and copy it to where it stays. Repeating this does no harm.

    Only one thing can show an image, because the image goes when that thing gets another one.
    """
    if kept := _read(_kept(group_id, image_id)):
        _, metadata = kept
        if metadata.get("owner") != owner:
            raise ApiError(Refusal.IMAGE_MISSING)
        return
    upload = _read(_uploaded(group_id, image_id))
    if upload is None:
        raise ApiError(Refusal.IMAGE_MISSING)
    start, _ = upload
    if start != _FIRST_BYTES:
        raise ApiError(Refusal.INVALID, [Problem("imageId", Code.FORMAT)])
    client().copy_object(
        Bucket=_BUCKET,
        CopySource={"Bucket": _BUCKET, "Key": _uploaded(group_id, image_id)},
        Key=_kept(group_id, image_id),
        MetadataDirective="REPLACE",
        Metadata={"owner": owner},
        ContentType=_TYPE,
        CacheControl=f"private, max-age={_VIEW_SECONDS}",
    )


def _delete(keys: Sequence[str]) -> None:
    client().delete_objects(Bucket=_BUCKET, Delete={"Objects": [{"Key": key} for key in keys], "Quiet": True})


def delete(group_id: str, image_id: str | None) -> None:
    """Delete an image that nothing shows any more, if there is one."""
    if image_id:
        _delete([_kept(group_id, image_id)])


def delete_all(group_id: str) -> None:
    """Delete every image of a group, also uploads that were never used."""
    for prefix in ("images", "pending"):
        while found := client().list_objects_v2(Bucket=_BUCKET, Prefix=f"{prefix}/{group_id}/").get("Contents"):
            _delete([image["Key"] for image in found])
