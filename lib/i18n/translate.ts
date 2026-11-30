// lib/i18n/translate.ts
//
// Message lookup with typed keys. English (messages/en.ts) is the source of
// truth: French and Spanish must have exactly the same keys or the build
// fails, so a missing translation is caught by `tsc`, not by a user.
//
// Placeholders are written {name} and filled from `vars`. The result is a
// plain string that React escapes when it renders it. Never pass a message
// to dangerouslySetInnerHTML: translations are text, not markup.
//
// Plurals: a message can be { one, other } (and optionally zero). The form is
// picked with Intl.PluralRules for the active language, from vars.count.
// French treats 0 as singular ("0 analyse restante"), which PluralRules
// already handles.

import { LANGUAGE_LOCALES, type Language } from './config';
import { en, type Messages } from './messages/en';
import { fr } from './messages/fr';
import { es } from './messages/es';

export const MESSAGES: Record<Language, Messages> = { en, fr, es };

export type Plural = { zero?: string; one: string; other: string };

type IsPlural<T> = T extends { one: string; other: string } ? true : false;

/** "a.b.c" for every message in the tree (plural groups count as one message). */
export type MessageKey<T = Messages> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : IsPlural<T[K]> extends true
      ? K
      : `${K}.${MessageKey<T[K]>}`;
}[keyof T & string];

export type MessageVars = Record<string, string | number>;

const pluralRulesCache = new Map<Language, Intl.PluralRules>();
const numberFormatCache = new Map<Language, Intl.NumberFormat>();

function pluralRules(language: Language) {
  let rules = pluralRulesCache.get(language);
  if (!rules) {
    rules = new Intl.PluralRules(LANGUAGE_LOCALES[language]);
    pluralRulesCache.set(language, rules);
  }
  return rules;
}

function numberFormat(language: Language) {
  let format = numberFormatCache.get(language);
  if (!format) {
    format = new Intl.NumberFormat(LANGUAGE_LOCALES[language]);
    numberFormatCache.set(language, format);
  }
  return format;
}

function lookup(tree: unknown, key: string): unknown {
  let node: unknown = tree;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function isPluralNode(node: unknown): node is Plural {
  return (
    !!node &&
    typeof node === 'object' &&
    typeof (node as Plural).one === 'string' &&
    typeof (node as Plural).other === 'string'
  );
}

function resolve(language: Language, key: string, vars?: MessageVars): string | undefined {
  const node = lookup(MESSAGES[language], key);
  if (typeof node === 'string') return node;
  if (isPluralNode(node)) {
    const count = typeof vars?.count === 'number' ? vars.count : Number(vars?.count ?? 0);
    if (count === 0 && node.zero) return node.zero;
    const form = pluralRules(language).select(count);
    return form === 'one' ? node.one : node.other;
  }
  return undefined;
}

function fill(template: string, language: Language, vars?: MessageVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in vars)) return match;
    const value = vars[name];
    return typeof value === 'number' ? numberFormat(language).format(value) : String(value);
  });
}

/**
 * For keys built at runtime (an onboarding answer id, for example). Returns
 * undefined when the message does not exist, so the caller can fall back to
 * its own text instead of showing a raw key.
 */
export function translateOptional(language: Language, key: string, vars?: MessageVars): string | undefined {
  const template = resolve(language, key, vars) ?? resolve('en', key, vars);
  return template === undefined ? undefined : fill(template, language, vars);
}

export function translate(language: Language, key: MessageKey, vars?: MessageVars): string {
  const template = resolve(language, key, vars) ?? resolve('en', key, vars);
  if (template === undefined) {
    if (process.env.NODE_ENV !== 'production') console.warn(`[i18n] Missing message: ${key}`);
    return key;
  }
  return fill(template, language, vars);
}
