import { afterEach, describe, expect, it, vi } from "vitest";

import { exclusiveIn, openChannel } from "./tabs";

afterEach(() => vi.unstubAllGlobals());

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("one after the other", () => {
  const order = async (exclusive: ReturnType<typeof exclusiveIn>) => {
    const told: string[] = [];
    const run = (name: string) =>
      exclusive(async () => {
        told.push(`${name} starts`);
        await tick();
        told.push(`${name} ends`);
        if (name === "a") throw new Error("a failed");
        return name;
      });
    const all = await Promise.allSettled([run("a"), run("b")]);
    expect(told).toEqual(["a starts", "a ends", "b starts", "b ends"]);
    expect(all).toMatchObject([
      { status: "rejected", reason: { message: "a failed" } },
      { status: "fulfilled", value: "b" },
    ]);
  };

  it("in this tab when the browser has no locks", () => {
    vi.stubGlobal("navigator", {});
    return order(exclusiveIn("test"));
  });

  it("in all tabs with the lock of the browser", async () => {
    let last: Promise<unknown> = Promise.resolve();
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => {
      const next = last.then(run);
      last = next.catch(() => undefined);
      return next;
    });
    vi.stubGlobal("navigator", { locks: { request } });
    await order(exclusiveIn("fairbuddy.queue"));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]?.[0]).toBe("fairbuddy.queue");
  });
});

describe("a channel", () => {
  it("reaches the others but not itself", async () => {
    vi.stubGlobal("window", globalThis);
    const [one, two] = [openChannel("test"), openChannel("test")];
    const [first, second] = [vi.fn(), vi.fn()];
    one.listen(first);
    const stop = two.listen(second);
    one.post({ type: "changed" });
    await vi.waitFor(() => expect(second).toHaveBeenCalledWith("changed"));
    expect(first).not.toHaveBeenCalled();
    stop();
    one.post({ type: "again" });
    two.post({ type: "back" });
    await vi.waitFor(() => expect(first).toHaveBeenCalledWith("back"));
    expect(second).toHaveBeenCalledTimes(1);
    one.close();
    two.close();
  });

  it("does not trip over what it does not know", async () => {
    vi.stubGlobal("window", globalThis);
    const [one, two] = [openChannel("test 2"), openChannel("test 2")];
    const heard = vi.fn();
    two.listen(heard);
    one.post(null as never);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(""));
    one.close();
    two.close();
  });

  it.each([
    ["while a page is prerendered", undefined],
    ["in a browser without channels", {}],
  ])("is silent %s", (_name, window) => {
    vi.stubGlobal("window", window);
    const channel = openChannel("test");
    const heard = vi.fn();
    channel.listen(heard)();
    channel.post({ type: "x" });
    channel.close();
    expect(heard).not.toHaveBeenCalled();
  });
});
