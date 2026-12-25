"use client";

import { useSyncExternalStore } from "react";

import { parseInvite } from "../lib/urls";

/** Survives signing in. Never part of a query, because that would reach a server. */
const KEY = "fairbuddy.invite";

function stored(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** The part after the # of this page or, after signing in, the one from before. */
function current(): string {
  return parseInvite(location.hash) ? location.hash : stored();
}

function subscribe(listener: () => void): () => void {
  addEventListener("hashchange", listener);
  return () => removeEventListener("hashchange", listener);
}

export function useInvite(): ReturnType<typeof parseInvite> {
  return parseInvite(useSyncExternalStore(subscribe, current));
}

export function keepInvite(): void {
  try {
    sessionStorage.setItem(KEY, current());
  } catch {
    // Storage is blocked: the link has to be opened again after signing in.
  }
}

export function forgetInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Then nothing was kept.
  }
}
