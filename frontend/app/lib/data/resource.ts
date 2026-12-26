import type { ApiClient } from "../client";
import type { App } from "./app";
import { ApiError } from "./retry";

export interface ResourceState<R> {
  status: "loading" | "ready" | "failed";
  data: R | null;
  error: ApiError | null;
}

export const LOADING: ResourceState<never> = {
  status: "loading",
  data: null,
  error: null,
};

type Source = Pick<App, "getClient" | "onResources" | "subscribe">;

/** Loads something that is never kept, and again when something was sent. Old data stays when that fails. */
export function watchResource<R>(
  source: Source,
  load: (client: ApiClient, signal: AbortSignal) => Promise<R>,
  show: (state: ResourceState<R>) => void,
): { reload: () => void; close: () => void } {
  let client: ApiClient | null = null;
  let abort = new AbortController();
  let data: R | null = null;

  async function run(from: ApiClient, isAsked: boolean): Promise<void> {
    abort.abort();
    abort = new AbortController();
    const { signal } = abort;
    try {
      const loaded = await load(from, signal);
      if (signal.aborted) return;
      data = loaded;
      show({ status: "ready", data, error: null });
    } catch (error) {
      if (signal.aborted) return;
      const reason =
        error instanceof ApiError ? error : new ApiError(500, "internal");
      if (data === null || isAsked) {
        show({ status: "failed", data, error: reason });
      }
    }
  }

  const reload = (isAsked: boolean) => {
    if (client) void run(client, isAsked);
  };
  /** Waits for the client, and starts again when it is another one: signed in, or out of the demo. */
  const follow = () => {
    const next = source.getClient();
    if (next === client) return;
    client = next;
    data = null;
    abort.abort();
    show(LOADING);
    reload(false);
  };

  const stops = [
    source.subscribe(follow),
    source.onResources(() => reload(false)),
  ];
  follow();
  return {
    reload: () => reload(true),
    close: () => {
      abort.abort();
      stops.forEach((stop) => stop());
    },
  };
}
