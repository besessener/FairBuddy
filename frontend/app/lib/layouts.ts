import { reloadOnce } from "./update";

type Desktop = typeof import("../desktop");
export type Layout = "mobile" | "desktop";

const listeners = new Set<() => void>();
let layout: Layout | undefined;
let desktop: Desktop | undefined;

function set(next: Layout): void {
  layout = next;
  listeners.forEach((listener) => listener());
}

function update(wide: MediaQueryList): void {
  // Paper is narrow, so printing would throw the desktop tree away.
  if (matchMedia("print").matches) return;
  if (!wide.matches) return set("mobile");
  import("../desktop").then(
    (loaded) => {
      desktop = loaded;
      if (wide.matches) set("desktop");
    },
    () => {
      // Gone after a deploy: a page that has shown nothing yet can start again with the new files.
      const isStarting = layout === undefined && navigator.onLine;
      if (!isStarting || !reloadOnce()) set("mobile");
    },
  );
}

// At import, so that the desktop code loads while the page still hydrates.
if (typeof window !== "undefined") {
  const wide = matchMedia("(min-width: 64rem)");
  wide.addEventListener("change", () => update(wide));
  update(wide);
}

/** Undefined until it is known; the skeleton stays until then. */
export function getLayout(): Layout | undefined {
  return layout;
}

export function subscribeLayout(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Only after `getLayout()` returned "desktop". */
export function getDesktop(): Desktop {
  return desktop!;
}
