import type { Access } from "../lib/client";
import { loadPublicApi } from "../lib/data/publicApi";

const PATIENCE_MS = 5_000;

/** When nobody can say, it is as if everybody may: signing up is refused then where it counts. */
export async function loadAccess(): Promise<Access> {
  try {
    const api = await loadPublicApi();
    return await api.getAccess(AbortSignal.timeout(PATIENCE_MS));
  } catch {
    return { limit: null, isFull: false };
  }
}
