"use client";

import { todayLocal } from "../lib/clock";
import { resolveLocale } from "../lib/i18n/core";
import { createFormat, type Format } from "../lib/i18n/format";
import { useLanguage } from "./language";

const formats = new Map<string, Format>();

export function useFormat(): Format {
  const language = useLanguage();
  const browser = typeof window === "undefined" ? [] : navigator.languages;
  const locale = resolveLocale(language, browser);
  // A new one every day, so that what was "Today" is written again.
  const key = `${locale} ${todayLocal()}`;
  const format = formats.get(key) ?? createFormat(locale);
  formats.set(key, format);
  return format;
}
