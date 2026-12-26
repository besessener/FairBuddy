"use client";

import { resolveLocale } from "../lib/i18n/core";
import { createFormat, type Format } from "../lib/i18n/format";
import { useLanguage } from "./language";

const formats = new Map<string, Format>();

export function useFormat(): Format {
  const language = useLanguage();
  const browser = typeof window === "undefined" ? [] : navigator.languages;
  const locale = resolveLocale(language, browser);
  const format = formats.get(locale) ?? createFormat(locale);
  formats.set(locale, format);
  return format;
}
