"use client";

import { useSyncExternalStore } from "react";

import type { Language } from "../lib/i18n/core";
import { currentLanguage, subscribePrefs } from "../lib/prefs";

/** English while prerendering: that HTML holds no words, or both languages. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribePrefs, currentLanguage, () => "en");
}
