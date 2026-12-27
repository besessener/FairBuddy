import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fetch = vi.fn<typeof globalThis.fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  vi.resetModules();
  fetch.mockReset().mockImplementation(async () => Response.json({ ok: true }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const load = async () => (await import("./publicApi")).loadPublicApi();

it("asks without a token", async () => {
  const api = await load();
  expect(await api.previewInvite("code")).toEqual({ ok: true });
  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api.example.com/public/invites/code");
  expect(new Headers(init?.headers).has("authorization")).toBe(false);
});

it("asks nothing that needs an account", async () => {
  const api = await load();
  await expect(api.getHome()).rejects.toMatchObject({ code: "unauthorized" });
  expect(fetch).not.toHaveBeenCalled();
});
