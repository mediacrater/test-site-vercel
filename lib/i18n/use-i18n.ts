'use client';

// lib/i18n/use-i18n.ts
//
// const { t, language, locale, setLanguage } = useI18n();
//   t('nav.dashboard')
//   t('topbar.scansLeft', { count: 3 })
//
// Reads the saved preference straight from the store, so no provider is
// needed and every component (and every open tab) stays in sync. The server
// render uses English; the saved language applies right after hydration.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_LANGUAGE, LANGUAGE_LOCALES, type Language } from './config';
import { getLanguage, setLanguage, subscribeToLanguage } from './language-store';
import { translate, translateOptional, type MessageKey, type MessageVars } from './translate';

export function useLanguage(): Language {
  return useSyncExternalStore(subscribeToLanguage, getLanguage, () => DEFAULT_LANGUAGE);
}

export function useI18n() {
  const language = useLanguage();
  const locale = LANGUAGE_LOCALES[language];

  const t = useCallback(
    (key: MessageKey, vars?: MessageVars) => translate(language, key, vars),
    [language]
  );

  /** Runtime-built keys; undefined when missing (see translateOptional). */
  const tOptional = useCallback(
    (key: string, vars?: MessageVars) => translateOptional(language, key, vars),
    [language]
  );

  const formatDate = useCallback(
    (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      new Date(value).toLocaleDateString(locale, options),
    [locale]
  );

  const formatDateTime = useCallback(
    (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      new Date(value).toLocaleString(locale, options),
    [locale]
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(locale, options).format(value),
    [locale]
  );

  return useMemo(
    () => ({ t, tOptional, language, locale, setLanguage, formatDate, formatDateTime, formatNumber }),
    [t, tOptional, language, locale, formatDate, formatDateTime, formatNumber]
  );
}

export type TFunction = ReturnType<typeof useI18n>['t'];

/**
 * Sets <html lang> to the app language while an app page is open, and back
 * to English when leaving for the (English-only) marketing pages. Screen
 * readers, spellcheck and browser translation all rely on this attribute.
 */
export function useDocumentLanguage(): void {
  const language = useLanguage();
  useEffect(() => {
    const root = document.documentElement;
    root.lang = LANGUAGE_LOCALES[language];
    return () => {
      root.lang = 'en';
    };
  }, [language]);
}
