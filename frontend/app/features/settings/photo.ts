import type { ApiClient, Profile, Ulid } from "../../lib/client";
import { ApiError } from "../../lib/data/retry";

/** Makes this my photo; without an id I have none any more. The picture is null when this device has lost it. */
export async function changePhoto(
  client: ApiClient,
  id: Ulid | null,
  jpeg: Blob | null,
): Promise<Profile> {
  if (!id) return client.deleteProfileImage();
  if (!jpeg) throw new ApiError(409, "image_missing");
  return client.setProfileImage(await client.uploadProfileImage(jpeg));
}
