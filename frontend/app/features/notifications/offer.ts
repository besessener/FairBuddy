import { answerPush, hasAnsweredPush, pushState } from "../../lib/pushMemory";

type Strip = (typeof import("./PushStrip"))["PushStrip"];

let strip: Strip | null = null;

export const offeredStrip = () => strip;

/** Loaded with the activity, so that both are drawn at once and nothing moves later. */
export async function preparePush(): Promise<void> {
  strip = null;
  if (pushState() !== "off" || hasAnsweredPush()) return;
  try {
    strip = (await import("./PushStrip")).PushStrip;
  } catch {
    // Nobody misses it, and the settings have it too.
  }
}

/** For good, whatever the answer was. */
export function endOffer(): void {
  strip = null;
  answerPush();
}
