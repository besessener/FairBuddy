"use client";

import { useSyncExternalStore } from "react";

import {
  getPrefs,
  getServerPrefs,
  type Prefs,
  subscribePrefs,
} from "../lib/prefs";

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs, getServerPrefs);
}
