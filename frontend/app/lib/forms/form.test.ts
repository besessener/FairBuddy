import { expect, test, vi } from "vitest";
import { createForm } from "./form";

function setUp(
  submit: (values: {
    name: string;
    note: string;
  }) => Promise<void> = async () => undefined,
) {
  const onInvalid = vi.fn();
  const form = createForm({
    initial: { name: "", note: "" },
    validate: ({ name, note }) => ({
      ...(name === "" && { name: "Enter a name" }),
      ...(name.length > 3 && { name: "Too long" }),
      ...(note === "bad" && { note: "Not this" }),
    }),
    submit,
    onInvalid,
  });
  return { form, onInvalid };
}

test("typing shows no error, leaving the field does", () => {
  const { form } = setUp();
  form.set("name", "Adam");
  expect(form.get()).toEqual({
    values: { name: "Adam", note: "" },
    errors: {},
    status: "idle",
  });
  form.blur("name");
  expect(form.get().errors).toEqual({ name: "Too long" });
});

test("walking past an untouched field is no mistake", () => {
  const { form } = setUp();
  form.blur("name");
  expect(form.get().errors).toEqual({});
});

test("a shown error follows the typing, others stay hidden", () => {
  const { form } = setUp();
  form.set("name", "Adam");
  form.blur("name");
  form.set("note", "bad");
  expect(form.get().errors).toEqual({ name: "Too long" });
  form.blur("note");
  expect(form.get().errors).toEqual({ name: "Too long", note: "Not this" });
  form.set("name", "");
  expect(form.get().errors).toEqual({ name: "Enter a name", note: "Not this" });
  form.set("name", "Ada");
  expect(form.get().errors).toEqual({ note: "Not this" });
});

test("submitting shows all errors and goes to the first field", async () => {
  const submit = vi.fn(async () => undefined);
  const { form, onInvalid } = setUp(submit);
  form.set("note", "bad");
  await form.submit();
  expect(form.get()).toMatchObject({
    errors: { name: "Enter a name", note: "Not this" },
    status: "idle",
  });
  expect(onInvalid.mock.calls).toEqual([["name"]]);
  expect(submit).not.toHaveBeenCalled();
  form.set("name", "Ada");
  await form.submit();
  expect(onInvalid).toHaveBeenLastCalledWith("note");
});

test("valid values are sent once", async () => {
  let finish = () => {};
  const submit = vi.fn(
    () => new Promise<void>((resolve) => (finish = resolve)),
  );
  const { form, onInvalid } = setUp(submit);
  form.set("name", "Ada");
  const first = form.submit();
  expect(form.get().status).toBe("sending");
  await form.submit();
  expect(submit.mock.calls).toEqual([[{ name: "Ada", note: "" }]]);
  form.set("note", "typed meanwhile");
  expect(form.get().status).toBe("sending");
  finish();
  await first;
  expect(form.get().status).toBe("idle");
  expect(onInvalid).not.toHaveBeenCalled();
});

test("a failure stays until something changes, and can be repeated", async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(undefined);
  const { form } = setUp(submit);
  form.set("name", "Ada");
  await form.submit();
  expect(form.get().status).toBe("failed");
  await form.submit();
  expect(form.get().status).toBe("idle");
  submit.mockRejectedValueOnce(new Error("offline"));
  await form.submit();
  form.set("name", "Eva");
  expect(form.get().status).toBe("idle");
});

test("listeners hear of changes until they leave, and get a new state each time", () => {
  const { form } = setUp();
  const listener = vi.fn();
  const leave = form.subscribe(listener);
  const before = form.get();
  form.set("name", "A");
  expect(listener).toHaveBeenCalledTimes(1);
  expect(form.get()).not.toBe(before);
  leave();
  form.set("name", "B");
  expect(listener).toHaveBeenCalledTimes(1);
});
