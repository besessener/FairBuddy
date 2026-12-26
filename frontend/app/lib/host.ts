/**
 * An open modal dialog makes everything outside it inert, so toasts and live regions have to move
 * into the topmost one.
 */
const listeners = new Set<() => void>();
let hosts: HTMLElement[] = [];

function set(next: HTMLElement[]): void {
  hosts = next;
  listeners.forEach((listener) => listener());
}

export function pushHost(host: HTMLElement): () => void {
  set([...hosts, host]);
  return () => set(hosts.filter((other) => other !== host));
}

/** Null: the page itself. */
export function getHost(): HTMLElement | null {
  return hosts.at(-1) ?? null;
}

export function subscribeHost(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
