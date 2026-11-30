'use client';

// components/language-toggle.tsx
//
// EN / FR / ES switch for the web app. A radio group (one choice, arrow keys
// move between options), so it works with a keyboard and screen readers.
// The choice is saved in localStorage by lib/i18n/language-store.ts and also
// sets the language AI results come back in for the next scan.
//
// variant="compact": three short codes, for the top bar and mobile menu.
// variant="full":    language names, for Settings.

import { useRef, type KeyboardEvent } from 'react';
import { LANGUAGES, LANGUAGE_NATIVE_NAMES, type Language } from '@/lib/i18n/config';
import { useI18n } from '@/lib/i18n/use-i18n';

export function LanguageToggle({
  variant = 'compact',
  className = '',
}: {
  variant?: 'compact' | 'full';
  className?: string;
}) {
  const { t, language, setLanguage } = useI18n();
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !back) return;
    event.preventDefault();
    const index = LANGUAGES.indexOf(language);
    const next = LANGUAGES[(index + (forward ? 1 : LANGUAGES.length - 1)) % LANGUAGES.length];
    setLanguage(next);
    buttonsRef.current[LANGUAGES.indexOf(next)]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t('language.label')}
      onKeyDown={onKeyDown}
      className={`inline-flex items-center rounded-full border border-border p-0.5 ${className}`}
    >
      {LANGUAGES.map((code: Language, index) => {
        const selected = code === language;
        return (
          <button
            key={code}
            ref={(el) => {
              buttonsRef.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            lang={code}
            title={LANGUAGE_NATIVE_NAMES[code]}
            onClick={() => setLanguage(code)}
            className={`rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              variant === 'full' ? 'px-3 py-1.5 text-sm' : 'px-2 py-1 text-xs uppercase'
            } ${
              selected
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
            }`}
          >
            {variant === 'full' ? (
              LANGUAGE_NATIVE_NAMES[code]
            ) : (
              <>
                <span aria-hidden="true">{code}</span>
                <span className="sr-only">{LANGUAGE_NATIVE_NAMES[code]}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
