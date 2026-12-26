import { expect, it, vi } from "vitest";

import { givePayer, takePayer } from "./payer";

it("goes to the open editor, and to nobody without one", () => {
  const [first, second] = [vi.fn(), vi.fn()];
  givePayer("ada");
  const leaveFirst = takePayer(first);
  givePayer("ben");
  expect(first).toHaveBeenCalledExactlyOnceWith("ben");

  // The next editor is there before the last one has gone.
  const leaveSecond = takePayer(second);
  leaveFirst();
  givePayer("kim");
  expect(second).toHaveBeenCalledExactlyOnceWith("kim");

  leaveSecond();
  givePayer("tom");
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
});
