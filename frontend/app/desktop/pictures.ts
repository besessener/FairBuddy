import type { EntryId } from "../lib/client";

/** Whether something that is dragged is a file, which is all the browser tells before it is dropped. */
export function hasFiles(data: Pick<DataTransfer, "types"> | null): boolean {
  return data?.types.includes("Files") ?? false;
}

/** Undefined: no files. Empty: there are files, but no picture among them. */
export function picturesOf(
  data: { files: Iterable<File> } | null,
): File[] | undefined {
  const files = [...(data?.files ?? [])];
  if (files.length === 0) return undefined;
  return files.filter(({ type }) => type.startsWith("image/"));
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

/** `others`: how many pictures came with it and are left out, because an entry has room for one. */
type Taker = (picture: File, others: number) => void;
let taker: Taker | null = null;
let waiting: Parameters<Taker> | null = null;

/** For the open editor, or for the one that is about to open. */
export function givePicture(...given: Parameters<Taker>): void {
  if (taker) taker(...given);
  else waiting = given;
}

/** The editor takes what has been given before and from now on. */
export function takePictures(next: Taker): () => void {
  taker = next;
  if (waiting) next(...waiting);
  waiting = null;
  return () => {
    if (taker === next) taker = null;
  };
}
