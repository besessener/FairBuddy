import type { EntryId } from "../lib/client";

/** Whether something that is dragged is a file, which is all the browser tells before it is dropped. */
export function hasFiles(data: Pick<DataTransfer, "types"> | null): boolean {
  return data?.types.includes("Files") ?? false;
}

/** The first picture. Null: there are files, but no picture among them. */
export function pictureOf(
  data: { files: Iterable<File> } | null,
): File | null | undefined {
  const files = [...(data?.files ?? [])];
  if (files.length === 0) return undefined;
  return files.find(({ type }) => type.startsWith("image/")) ?? null;
}

export type Target =
  { kind: "editor" } | { kind: "row"; id: EntryId } | { kind: "group" };

/** Where a picture belongs. An open editor also takes what is dropped beside it, only not on a row. */
export function targetOf(
  row: { entry?: string; kind?: string } | undefined,
  isEditing: boolean,
): Target {
  if (row?.entry && row.kind !== "payment") {
    return { kind: "row", id: row.entry };
  }
  return { kind: isEditing ? "editor" : "group" };
}

type Taker = (picture: File) => void;
let taker: Taker | null = null;
let waiting: File | null = null;

/** For the open editor, or for the one that is about to open. */
export function givePicture(picture: File): void {
  if (taker) taker(picture);
  else waiting = picture;
}

/** The editor takes what has been given before and from now on. */
export function takePictures(next: Taker): () => void {
  taker = next;
  if (waiting) next(waiting);
  waiting = null;
  return () => {
    if (taker === next) taker = null;
  };
}
