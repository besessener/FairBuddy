type Load = () => Promise<unknown>;

export const loadAll = async (loads: Load[]) =>
  Promise.allSettled(loads.map(async (load) => load()));

/**
 * Loads what opens next once the screen has settled, the most likely first. The service worker
 * keeps the files, so they also open without a connection from then on. Returns how to stop.
 */
export function preloadLater(first: Load[], then: Load[], afterMs: number) {
  const timer = setTimeout(() => {
    void loadAll(first).then(async () => loadAll(then));
  }, afterMs);
  return () => clearTimeout(timer);
}
