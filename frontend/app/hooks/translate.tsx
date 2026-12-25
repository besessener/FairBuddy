"use client";

import {
  type Catalogue,
  type Language,
  type Translate,
  translator,
} from "../lib/i18n/core";
import { useLanguage } from "./language";

const translators = new WeakMap<object, Partial<Record<Language, unknown>>>();

export function useT<E>(catalogue: Catalogue<E>): Translate<E> {
  const language = useLanguage();
  const made = translators.get(catalogue) ?? {};
  translators.set(catalogue, made);
  made[language] ??= translator(catalogue, language);
  return made[language] as Translate<E>;
}
