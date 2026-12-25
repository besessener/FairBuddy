import type {
  ApiClient,
  GroupId,
  ImageId,
  Mutation,
  Receipt,
  Ulid,
} from "../client";
import { ApiError } from "./retry";

export interface Blobs {
  get(id: Ulid): Promise<Blob | null>;
  /** The id a picture got when it was uploaded, so that a repeat does not upload it twice. */
  uploaded(id: Ulid): Promise<ImageId | null>;
  keepUploaded(id: Ulid, image: ImageId | null): Promise<void>;
}

async function upload(
  client: ApiClient,
  group: GroupId,
  id: Ulid,
  blobs: Blobs,
): Promise<ImageId> {
  const jpeg = await blobs.get(id);
  if (!jpeg) throw new ApiError(409, "image_missing");
  const image = await client.uploadImage(group, jpeg);
  await blobs.keepUploaded(id, image);
  return image;
}

/** An upload that was never attached expires after a day: then the picture is uploaded once more. */
async function attach<R>(
  client: ApiClient,
  group: GroupId,
  id: Ulid,
  blobs: Blobs,
  set: (image: ImageId) => Promise<R>,
): Promise<R> {
  const image = await blobs.uploaded(id);
  if (image) {
    try {
      return await set(image);
    } catch (error) {
      const expired =
        error instanceof ApiError && error.code === "image_missing";
      if (!expired) throw error;
      await blobs.keepUploaded(id, null);
    }
  }
  return set(await upload(client, group, id, blobs));
}

/** Sends one mutation. Every call may be repeated: ids and versions decide on the server. */
export async function send(
  client: ApiClient,
  mutation: Mutation,
  blobs: Blobs,
): Promise<Receipt> {
  if (mutation.kind === "profile.put") {
    return { profile: await client.putProfile(mutation.profile) };
  }
  if (mutation.kind === "group.create") {
    return { group: await client.createGroup(mutation.group) };
  }
  const { groupId } = mutation;
  const entry = async (result: ReturnType<ApiClient["createEntry"]>) => ({
    entry: { groupId, result: await result },
  });
  switch (mutation.kind) {
    case "group.update":
      return { group: await client.updateGroup(groupId, mutation.patch) };
    case "group.link":
      await client.updateGroupLink(groupId, mutation.patch);
      return {};
    case "group.image": {
      const group = mutation.blobId
        ? await attach(client, groupId, mutation.blobId, blobs, (image) =>
            client.setGroupImage(groupId, image),
          )
        : await client.deleteGroupImage(groupId);
      return { group };
    }
    case "member.add":
      return { group: await client.addMember(groupId, mutation.member) };
    case "member.rename": {
      const { memberId, name } = mutation;
      return { group: await client.renameMember(groupId, memberId, name) };
    }
    case "entry.create":
      return entry(client.createEntry(groupId, mutation.entry));
    case "entry.update": {
      const { entryId, update } = mutation;
      return entry(client.updateEntry(groupId, entryId, update));
    }
    case "entry.delete": {
      const { entryId, version } = mutation;
      return entry(client.deleteEntry(groupId, entryId, version));
    }
    case "entry.restore":
      return entry(client.restoreEntry(groupId, mutation.entry.id));
    case "entry.confirm":
      return entry(client.confirmEntry(groupId, mutation.entryId));
    case "entry.image": {
      const { entryId, blobId } = mutation;
      return entry(
        blobId
          ? attach(client, groupId, blobId, blobs, (image) =>
              client.setEntryImage(groupId, entryId, image),
            )
          : client.deleteEntryImage(groupId, entryId),
      );
    }
  }
}
