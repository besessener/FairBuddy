import type { Command } from "./keymap";

/** Undefined: not possible right now. */
export type Handlers = Partial<Record<Command, (() => void) | undefined>>;

let providers: (() => Handlers)[] = [];

/**
 * The last provider that can do something wins, such as an open editor over the page. `isBase`: what always works,
 * unless the page does it in its own way.
 */
export function provide(handlers: () => Handlers, isBase = false): () => void {
  providers = isBase ? [handlers, ...providers] : [...providers, handlers];
  return () => {
    providers = providers.filter((other) => other !== handlers);
  };
}

const handlerOf = (command: Command) =>
  providers.map((handlers) => handlers()[command]).findLast(Boolean);

/** Whether somebody on the screen can do that. */
export function can(command: Command): boolean {
  return handlerOf(command) !== undefined;
}

/** False when nobody can. */
export function run(command: Command): boolean {
  const handler = handlerOf(command);
  handler?.();
  return handler !== undefined;
}
