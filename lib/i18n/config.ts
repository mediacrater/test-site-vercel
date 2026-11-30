// lib/i18n/config.ts
//
// The one list of languages the web app supports. Everything else (the
// toggle, the stored preference, the value sent to the VPS for AI output)
// reads from here, so adding a language later is: add it to LANGUAGES, add
// its message file, and add it to the VPS allowlist (utils/outputLanguage.js).
//
// SECURITY: the stored value and anything sent to the API is always one of
// these codes. Unknown or tampered values fall back to the default instead
// of being passed along, so the language setting can never carry free text
// into a request or a prompt.

export const LANGUAGES = ['en', 'fr', 'es'] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'en';

/** localStorage key for the user's choice. Holds only a language code. */
export const LANGUAGE_STORAGE_KEY = 'mc_language';

/** BCP 47 tags for <html lang>, dates and numbers. French follows Quebec usage. */
export const LANGUAGE_LOCALES: Record<Language, string> = {
  en: 'en-US',
  fr: 'fr-CA',
  es: 'es',
};

/** Each language's name written in that language, for the toggle. */
export const LANGUAGE_NATIVE_NAMES: Record<Language, string> = {
  en: 'English',
  fr: 'Français',
  es: 'Español',
};

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** Accepts "fr", "FR", "fr-CA", "es-419"; returns null for anything else. */
export function matchLanguage(value: unknown): Language | null {
  if (typeof value !== 'string') return null;
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  return isLanguage(base) ? base : null;
}
