/** After this, whatever was expected does not come, and keys are shortcuts again. */
const PATIENCE = 3000;

let text = "";
let until = -Infinity;

/** A text field is about to appear, and nobody waits for it before typing. */
export function expectField(at: number): void {
  text = "";
  until = at + PATIENCE;
}

/** True: the key belongs to the coming field, so it is no shortcut. */
export function keepKey(key: string, at: number): boolean {
  if (at > until) return false;
  if (key === "Backspace") text = text.slice(0, -1);
  else if ([...key].length === 1) text += key;
  else return false;
  return true;
}

/** What was typed so far. */
export function keysSoFar(): string {
  return text;
}

/** The field is there: what was typed before it, once. */
export function takeKeys(): string {
  const typed = text;
  text = "";
  until = -Infinity;
  return typed;
}
