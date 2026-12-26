"use client";

import { useLanguage } from "../hooks/language";
import { useTitle } from "../hooks/title";
import type { Language } from "../lib/i18n/core";

/** For prerendered pages, whose title in the HTML is English. */
export function PageTitle(titles: Record<Language, string>) {
  useTitle(titles[useLanguage()]);
  return null;
}
