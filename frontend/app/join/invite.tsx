"use client";

import { useSyncExternalStore } from "react";

import { parseInvite } from "../lib/urls";

/** Survives signing in. Never part of a query, because that would reach a server. */
const KEY = "fairbuddy.invite";
const GROUP_KEY = "fairbuddy.invite.group";

function stored(key = KEY): string {
  try {
    return sessionStorage.getItem(key) ?? "";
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

/** The code that waits, which opens the door to an account. */
export function keptInvite(): string | undefined {
  return parseInvite(stored())?.code;
}

/** The name of the group that waits, for the page where people sign in. Empty when nobody knows. */
export function invitedTo(): string {
  return stored(GROUP_KEY);
}

export function keepInvite(group: string): void {
  try {
    sessionStorage.setItem(KEY, current());
    sessionStorage.setItem(GROUP_KEY, group);
  } catch {
    // Storage is blocked: the link has to be opened again after signing in.
  }
}

export function forgetInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(GROUP_KEY);
  } catch {
    // Then nothing was kept.
  }
}
