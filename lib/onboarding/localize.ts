// lib/onboarding/localize.ts
//
// The onboarding questions in the app language. questions.ts keeps the
// English wording and the answer ids (what gets saved); this swaps in the
// translated title, helper, labels and examples from lib/i18n at render time.
// Anything without a translation keeps its English text, so adding a question
// or an answer never shows a raw message key.

import type { MessageVars } from '@/lib/i18n/translate';
import type { Question } from './questions';

type TOptional = (key: string, vars?: MessageVars) => string | undefined;

// Questions whose answers share the ad-volume ranges.
const VOLUME_QUESTIONS = new Set(['monthly_ads', 'ads_per_client']);

export function localizeQuestion(question: Question, tOptional: TOptional): Question {
  const base = `onboarding.questions.${question.id}`;

  return {
    ...question,
    title: tOptional(`${base}.title`) ?? question.title,
    helper: question.helper ? tOptional(`${base}.helper`) ?? question.helper : undefined,
    options: question.options.map((option) => {
      if (VOLUME_QUESTIONS.has(question.id)) {
        return { ...option, label: tOptional(`onboarding.questions.volume.${option.value}`) ?? option.label };
      }
      // Either { label, example } or a plain string label.
      const label =
        tOptional(`${base}.options.${option.value}.label`) ??
        tOptional(`${base}.options.${option.value}`) ??
        option.label;
      const example = option.example
        ? tOptional(`${base}.options.${option.value}.example`) || option.example
        : undefined;
      return { ...option, label, example };
    }),
  };
}
