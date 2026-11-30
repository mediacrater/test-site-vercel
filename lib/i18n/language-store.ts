// lib/i18n/language-store.ts
//
// The saved language preference, readable from React (useLanguage) and from
// plain modules like lib/mediacrater/scanApi.ts (getLanguage).
//
// Storage rules:
//   - localStorage holds the code only ("en" / "fr" / "es"). No personal data.
//   - Every read is validated against the allowlist; a tampered value is
//     ignored, not used.
//   - If localStorage is blocked (some privacy modes throw on access) the
//     choice still works for the current page via an in-memory copy.
//   - No saved choice yet: follow the browser's languages if one is
//     supported, otherwise English. Nothing is written until the user picks,
//     so the browser setting keeps applying until then.
//   - Other open tabs follow a change through the "storage" event.

import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  matchLanguage,
  type Language,
} from './config';

const CHANGE_EVENT = 'mc-language-change';

let memoryLanguage: Language | null = null;

function readSaved(): Language | null {
  try {
    return matchLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return memoryLanguage;
  }
}

function browserLanguage(): Language | null {
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
  for (const candidate of candidates) {
    const match = matchLanguage(candidate);
    if (match) return match;
  }
  return null;
}

/** Current language. Safe to call anywhere; returns the default on the server. */
export function getLanguage(): Language {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  return readSaved() ?? memoryLanguage ?? browserLanguage() ?? DEFAULT_LANGUAGE;
}

export function setLanguage(next: Language): void {
  const language = matchLanguage(next);
  if (!language || typeof window === 'undefined') return;
  memoryLanguage = language;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage blocked: the in-memory copy keeps this page in the new language.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** For useSyncExternalStore. */
export function subscribeToLanguage(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LANGUAGE_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('languagechange', onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('languagechange', onChange);
  };
}
