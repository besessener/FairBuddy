import type { ImageId } from "./client";

/** Where photos of people come from. The data layer brings it; pages without data have no photos. */
export interface FaceSource {
  /** For `<img>`, once the photo is on this device. */
  url(id: ImageId): string | null;
  /** Calls `onFound` for each photo that has arrived. What cannot be had now is left out. */
  load(ids: ImageId[], onFound: () => void): Promise<void>;
}

let source: FaceSource | null = null;
/** What is on the page, with how often. */
const wanted = new Map<ImageId, number>();
const loading = new Set<ImageId>();
let fresh: ImageId[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const faceUrl = (id: ImageId) => source?.url(id) ?? null;

export function subscribeFaces(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function load(ids: ImageId[]): void {
  const missing = ids.filter((id) => !loading.has(id) && !faceUrl(id));
  if (!source || missing.length === 0) return;
  missing.forEach((id) => loading.add(id));
  void source
    .load(missing, tell)
    .catch(() => undefined) // the emoji stays
    .finally(() => missing.forEach((id) => loading.delete(id)));
}

/** Loads the photo unless it is here already. Returns how to say that it has left the page. */
export function wantFace(id: ImageId): () => void {
  const count = wanted.get(id) ?? 0;
  wanted.set(id, count + 1);
  // Everything that appears together is asked for once.
  if (count === 0 && fresh.push(id) === 1) {
    queueMicrotask(() => {
      const ids = fresh;
      fresh = [];
      load(ids);
    });
  }
  return () => {
    const left = wanted.get(id)! - 1;
    if (left > 0) wanted.set(id, left);
    else wanted.delete(id);
  };
}

/** For example when the connection is back. */
export function loadMissingFaces(): void {
  load([...wanted.keys()]);
}

/** With null nothing of the last person stays on the page. */
export function takeFacesFrom(next: FaceSource | null): void {
  source = next;
  loading.clear();
  tell();
  loadMissingFaces();
}
