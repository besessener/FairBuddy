import { expect, it, vi } from "vitest";

import type { ApiClient } from "../../lib/client";
import { changePhoto } from "./photo";

const jpeg = new Blob(["jpeg"]);
const client = () => ({
  uploadProfileImage: vi.fn(async () => "uploaded"),
  setProfileImage: vi.fn(async (id: string) => ({ imageId: id })),
  deleteProfileImage: vi.fn(async () => ({ imageId: null })),
});
const run = (
  to: ReturnType<typeof client>,
  id: string | null,
  kept: Blob | null = jpeg,
) => changePhoto(to as unknown as ApiClient, id, kept);

it("uploads a photo and makes it mine", async () => {
  const to = client();
  expect(await run(to, "local")).toEqual({ imageId: "uploaded" });
  expect(to.uploadProfileImage).toHaveBeenCalledWith(jpeg);
  expect(to.deleteProfileImage).not.toHaveBeenCalled();
});

it("removes it", async () => {
  const to = client();
  expect(await run(to, null)).toEqual({ imageId: null });
  expect(to.uploadProfileImage).not.toHaveBeenCalled();
});

it("says so when the picture is lost, instead of removing the photo", async () => {
  const to = client();
  await expect(run(to, "local", null)).rejects.toMatchObject({
    status: 409,
    code: "image_missing",
  });
  expect(to.deleteProfileImage).not.toHaveBeenCalled();
});
