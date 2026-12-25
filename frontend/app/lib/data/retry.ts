import type { ApiErrorCode, Entry, FieldError, Group, Rule } from "../client";

interface Details {
  fields?: FieldError[];
  current?: Entry | Group | Rule | null;
  retryAfterMs?: number;
}

/** The only error an `ApiClient` rejects with, apart from the `AbortError` of a read that was given up. */
export class ApiError extends Error {
  readonly fields: FieldError[];
  /** The stored entry, group or rule for a conflict. */
  readonly current: Entry | Group | Rule | null;
  readonly retryAfterMs?: number;

  constructor(
    /** HTTP status; 0 when no answer came. */
    readonly status: number,
    readonly code: ApiErrorCode,
    { fields = [], current = null, retryAfterMs }: Details = {},
  ) {
    super(code);
    this.name = "ApiError";
    this.fields = fields;
    this.current = current;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Whether sending the same request again can help. */
export function isTransient(error: ApiError): boolean {
  const { status } = error;
  return (
    status === 0 ||
    status === 408 ||
    status === 425 ||
    status === 429 ||
    status >= 500
  );
}

const FIRST_WAIT_MS = 500;
const LONGEST_WAIT_MS = 30_000;

/** Full jitter: anything up to 0.5 s after the first failure, doubling to 30 s. */
export function backoffMs(failures: number, random = Math.random): number {
  const most = Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (failures - 1));
  return Math.round(random() * most);
}

export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

const TRIES = 3;

/** Repeats a request while `again` says so, at most three times in all. */
export async function withRetry<R>(
  run: () => Promise<R>,
  again: (error: ApiError) => boolean,
  signal?: AbortSignal,
): Promise<R> {
  for (let failures = 1; ; failures++) {
    try {
      return await run();
    } catch (error) {
      const retry =
        failures < TRIES && error instanceof ApiError && again(error);
      if (!retry) throw error;
      await wait(error.retryAfterMs ?? backoffMs(failures), signal);
    }
  }
}
