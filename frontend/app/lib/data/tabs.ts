/** Runs one after the other in all tabs of this browser, or at least in this one. */
export function exclusiveIn(
  name: string,
): <R>(run: () => Promise<R>) => Promise<R> {
  let last: Promise<unknown> = Promise.resolve();
  return <R>(run: () => Promise<R>): Promise<R> => {
    if (globalThis.navigator?.locks) {
      return navigator.locks.request(name, run) as Promise<R>;
    }
    const next = last.then(run);
    last = next.catch(() => undefined);
    return next;
  };
}

export interface Channel {
  post(message: { type: string }): void;
  listen(listener: (type: string) => void): () => void;
  close(): void;
}

const SILENT: Channel = {
  post: () => undefined,
  listen: () => () => undefined,
  close: () => undefined,
};

/** Reaches the other tabs, never this one. Nobody hears it while a page is prerendered. */
export function openChannel(name: string): Channel {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return SILENT;
  }
  const channel = new BroadcastChannel(name);
  return {
    post: (message) => channel.postMessage(message),
    listen: (listener) => {
      const onMessage = ({ data }: MessageEvent<{ type?: string } | null>) =>
        listener(data?.type ?? "");
      channel.addEventListener("message", onMessage);
      return () => channel.removeEventListener("message", onMessage);
    },
    close: () => channel.close(),
  };
}
