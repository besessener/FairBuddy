import { passToast } from "./toast";
import { ulid } from "./ulid";

/**
 * Overlays live in the URL (entry, editor, settle). Layers are dialogs that do not: each has a
 * history entry of its own with the same URL, so that Back closes it first.
 */
interface OverlayState {
  /** This session pushed the overlay below, so Back leads out of it. */
  overlay?: boolean;
  /** Pushed with the address that it still has. */
  isDirect?: boolean;
  layer?: string;
}
interface Layer {
  id: string;
  /** Can return a promise: a dialog moves away before it is closed. */
  onBack: () => unknown;
  entered: boolean;
}

let layers: Layer[] = [];
let traversal: Promise<void> | null = null;
let closing: Promise<void> | null = null;
/** The dialogs that Back has closed last. */
let leaving: Promise<unknown> | null = null;
/** The URL set while a dialog was open, for the entry below it. */
let moved: string | null = null;

const state = () => (history.state ?? {}) as OverlayState;
const depth = () => layers.filter((layer) => layer.entered).length;

/** `history.go` works later; until then nothing else may touch the history. */
function traverse(steps: number): Promise<void> {
  traversal ??= new Promise<void>((resolve) => {
    addEventListener("popstate", () => resolve(), { once: true });
    history.go(-steps);
  }).then(() => {
    traversal = null;
  });
  return traversal;
}

function onPopState(): void {
  const kept = layers.findIndex((layer) => layer.id === state().layer) + 1;
  const left = layers.slice(kept).filter((layer) => layer.entered);
  layers = layers.filter((layer) => !left.includes(layer));
  if (moved && depth() === 0) {
    history.replaceState({ overlay: state().overlay }, "", moved);
    moved = null;
  }
  leaving = Promise.all(left.reverse().map((layer) => layer.onBack()));
}

function whenStill(action: () => void): void {
  if (traversal) void traversal.then(action);
  else action();
}

function enter(layer: Layer): void {
  const { overlay, layer: current } = state();
  const next: OverlayState = { overlay, layer: layer.id };
  // An entry whose dialog is gone (swapped, or from before a reload) is used again.
  const abandoned = current && !layers.some(({ id }) => id === current);
  if (abandoned) history.replaceState(next, "");
  else history.pushState(next, "");
  layer.entered = true;
}

export function openOverlay(url: string): void {
  passToast();
  whenStill(() =>
    history.pushState({ overlay: true, isDirect: true }, "", url),
  );
}

/** False once `moveOverlay` has led on from what was opened. */
export function isDirect(): boolean {
  return Boolean(state().isDirect);
}

/** From one entry to the next, or a changed filter: no step in the history. */
export function moveOverlay(url: string): void {
  whenStill(() => {
    const { overlay, layer } = state();
    if (depth() > 0) moved = url;
    history.replaceState({ overlay, layer }, "", url);
  });
}

async function close(url: string): Promise<void> {
  await traversal;
  const above = depth();
  layers = [];
  moved = null;
  if (state().overlay) return traverse(above + 1);
  if (above > 0) await traverse(above);
  history.replaceState({}, "", url);
}

/** Resolves when the URL has changed; only then may something else navigate. */
export function closeOverlay(url: string): Promise<void> {
  closing ??= close(url).finally(() => {
    closing = null;
  });
  return closing;
}

export function hasLayers(): boolean {
  return depth() > 0;
}

/** Closes all dialogs above the page, before a link in one of them leads elsewhere. */
export async function closeLayers(): Promise<void> {
  // One that has closed in this moment leaves its history entry a microtask later.
  await Promise.resolve();
  await traversal;
  if (depth() === 0) return;
  await traverse(depth());
  // One with an address of its own changes that at its end, which would call the next navigation off.
  await leaving;
  await closing;
}

/** Calls `onBack` when the user goes back. The returned function removes the layer without that. */
export function pushLayer(onBack: Layer["onBack"]): () => void {
  const layer: Layer = { id: ulid(), onBack, entered: false };
  removeEventListener("popstate", onPopState);
  addEventListener("popstate", onPopState);
  layers.push(layer);
  whenStill(() => {
    if (layers.includes(layer)) enter(layer);
  });

  return () => {
    if (!layers.includes(layer)) return;
    layers = layers.filter((other) => other !== layer);
    // One task later, because a dialog that replaces this one takes over the history entry.
    queueMicrotask(() => {
      if (state().layer === layer.id && !traversal) void traverse(1);
    });
  };
}
