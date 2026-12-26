import { expect, it } from "vitest";

import { renameNames, renameSplit } from "./rename";

const rename = (id: string) => (id === "A" ? "Z" : id);

it("gives a person another id wherever an entry names them", () => {
  const payers = { A: 600, B: 300 };
  const members = ["A", "B"];
  const units = { A: 2, B: 1 };
  expect(
    renameNames(
      {
        title: "A",
        payers,
        split: {
          mode: "items",
          members,
          items: [{ name: "A", price: 1, units }],
        },
      },
      rename,
    ),
  ).toEqual({
    title: "A",
    payers: { Z: 600, B: 300 },
    split: {
      mode: "items",
      members: ["Z", "B"],
      items: [{ name: "A", price: 1, units: { Z: 2, B: 1 } }],
    },
  });
  expect(payers).toEqual({ A: 600, B: 300 });
});

it("does the same with every kind of split", () => {
  expect(renameSplit({ mode: "equal", members: ["B", "A"] }, rename)).toEqual({
    mode: "equal",
    members: ["B", "Z"],
  });
  for (const mode of ["shares", "percent", "exact"] as const) {
    const values = { A: 1, B: 2 };
    expect(renameSplit({ mode, values }, rename)).toEqual({
      mode,
      values: { Z: 1, B: 2 },
    });
  }
  // The default split of a group.
  expect(renameSplit({ mode: "equal" }, rename)).toEqual({ mode: "equal" });
});
