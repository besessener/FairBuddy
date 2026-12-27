import type { ApiClient } from "../client";
import { ApiError } from "./retry";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

/** The API for pages that nobody has to be signed in for. Loaded when they need it. */
export async function loadPublicApi(): Promise<ApiClient> {
  const { createHttpApi } = await import("./http");
  return createHttpApi({
    baseUrl: API_URL,
    getToken: () => Promise.reject(new ApiError(401, "unauthorized")),
    onReach: () => undefined,
    now: () => Date.now(),
  });
}
