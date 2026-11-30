//components/onboarding/plan-screen.tsx
'use client';

// The screen after the last onboarding question: one recommended plan, the
// reason for it, and three ways on:
//   - buy it now (monthly or yearly)        -> Stripe Checkout
//   - "I'll stick with the free trial first" -> the dashboard
//   - "Compare all plans"                    -> /buy-scans
//
// Honesty rules this screen follows:
//   - the plan comes from lib/onboarding/recommend.ts (the smallest plan that
//     covers what the person said they run) and the reasoning is shown
//   - prices, scans and the yearly maths are read from lib/mediacrater/plans.ts,
//     the same numbers the buy page shows
//   - the decline button is as easy to reach as the buy button
//
// This component only shows things and reports clicks. Saving the decision
// and opening Stripe happen in onboarding-flow.tsx.
//
// CHANGES (language): text, numbers and the reasoning follow the app
// language; the reasoning is rebuilt from recommendation.basis.

import { useState } from 'react';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import {
  CURRENCY,
  DEEP_SCAN_COST,
  PLANS,
  deepScans,
  intervalFor,
  yearlyPerMonth,
  yearlyPrice,
  type Interval,
} from '@/lib/mediacrater/plans';
import type { Recommendation } from '@/lib/onboarding/recommend';
import type { TrialPhase } from '@/lib/mediacrater/useTrialState';
import { useI18n, type TFunction } from '@/lib/i18n/use-i18n';

export type PlanScreenAction = 'buy' | 'decline' | 'compare';

interface PlanScreenProps {
  recommendation: Recommendation;
  trialPhase: TrialPhase;
  /** Which button is working right now, if any. All buttons are locked meanwhile. */
  busy: PlanScreenAction | null;
  error: string | null;
  /** The person came back from Stripe without paying. */
  returnedFromCheckout: boolean;
  onBuy: (interval: Interval) => void;
  onDecline: (interval: Interval) => void;
  onCompare: (interval: Interval) => void;
  /** Absent when going back to the questions is not possible. */
  onBack?: () => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

// The decline button says what will actually happen to this account.
function declineLabel(phase: TrialPhase, t: TFunction): string {
  if (phase === 'trial') return t('onboarding.plan.declineTrial');
  if (phase === 'none') return t('onboarding.plan.declineFree');
  return t('onboarding.plan.declineOther');
}

export function PlanScreen({
  recommendation,
  trialPhase,
  busy,
  error,
  returnedFromCheckout,
  onBuy,
  onDecline,
  onCompare,
  onBack,
  headingRef,
}: PlanScreenProps) {
  const { plan, overCapacity, basis } = recommendation;
  const { t, tOptional, formatNumber } = useI18n();
  const [wanted, setWanted] = useState<Interval>('month');

  const largest = PLANS[PLANS.length - 1];
  const firstSentence =
    basis.kind === 'agency'
      ? t('onboarding.plan.reasonAgency', {
          clients: basis.clients,
          ads: basis.adsEach,
          estimate: basis.clients * basis.adsEach,
        })
      : t('onboarding.plan.reasonVolume', {
          range: tOptional(`onboarding.questions.volumeInline.${basis.answer}`) ?? basis.answer,
        });
  const reason = `${firstSentence} ${
    overCapacity
      ? t('onboarding.plan.overCapacity', { plan: largest.name, scans: largest.scans })
      : t('onboarding.plan.covers', { plan: plan.name, scans: plan.scans })
  }`;
  const interval = intervalFor(plan, wanted);
  const yearly = interval === 'year';
  const locked = busy !== null;

  return (
    <div>
      <p className="text-sm font-bold uppercase tracking-wide text-primary">{t('onboarding.plan.recommended')}</p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mt-2 font-display text-3xl font-extrabold tracking-tight text-foreground focus:outline-none sm:text-4xl"
      >
        {t('onboarding.plan.heading', { plan: plan.name })}
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">{reason}</p>

      {returnedFromCheckout && (
        <p
          role="status"
          className="mt-5 rounded-lg border border-border bg-secondary px-4 py-3 text-sm text-foreground"
        >
          {t('onboarding.plan.returned')}
        </p>
      )}

      <div className="mt-6 rounded-2xl border border-primary bg-card p-5 shadow-sm ring-1 ring-primary/30 sm:p-6">
        {!plan.monthlyOnly && (
          <div
            role="group"
            aria-label={t('onboarding.plan.billingPeriod')}
            className="mb-5 inline-flex rounded-full border border-border bg-background p-1"
          >
            {(['month', 'year'] as Interval[]).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={wanted === option}
                disabled={locked}
                onClick={() => setWanted(option)}
                className={`min-h-[40px] rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-60 motion-reduce:transition-none ${
                  wanted === option
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground/70 hover:text-foreground'
                }`}
              >
                {option === 'month' ? t('onboarding.plan.monthly') : t('onboarding.plan.yearly')}
                {option === 'year' && (
                  <span className="ml-2 text-[11px] font-bold uppercase tracking-wide opacity-90">
                    {t('onboarding.plan.twoMonthsFree')}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-display text-4xl font-extrabold text-foreground">
            {t('onboarding.plan.price', { price: yearly ? yearlyPrice(plan) : plan.price })}
          </span>
          <span className="text-sm text-muted-foreground">
            {yearly
              ? t('onboarding.plan.perYear', { currency: CURRENCY })
              : t('onboarding.plan.perMonth', { currency: CURRENCY })}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {yearly
            ? t('onboarding.plan.yearlyBilled', {
                price: formatNumber(Number(yearlyPerMonth(plan)), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
              })
            : plan.monthlyOnly
              ? t('onboarding.plan.monthlyNoYearly')
              : t('onboarding.plan.monthlyBilled')}
        </p>

        <ul className="mt-5 space-y-2.5 text-sm text-foreground">
          <li className="flex items-start gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-sev-low" strokeWidth={2.5} aria-hidden="true" />
            <span>
              {yearly ? (
                <>
                  <span className="font-semibold">{t('onboarding.plan.scansEveryMonth', { count: plan.scans })}</span>.{' '}
                  {t('onboarding.plan.carryOver')}
                </>
              ) : (
                <span className="font-semibold">{t('onboarding.plan.scansMonth', { count: plan.scans })}</span>
              )}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-sev-low" strokeWidth={2.5} aria-hidden="true" />
            <span>
              {t('onboarding.plan.deepScans', { count: deepScans(plan), cost: DEEP_SCAN_COST })}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-sev-low" strokeWidth={2.5} aria-hidden="true" />
            <span>{t('onboarding.plan.extras')}</span>
          </li>
        </ul>

        {overCapacity && (
          <p className="mt-5 rounded-lg border border-border bg-secondary px-4 py-3 text-sm text-foreground">
            {t('onboarding.plan.needMore', { count: plan.scans })}{' '}
            <a
              href="/solutions"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary underline underline-offset-2"
            >
              {t('onboarding.plan.talkToUs')}
            </a>
            .
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400"
          >
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onBuy(interval)}
            disabled={locked}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            {busy === 'buy' && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {busy === 'buy'
              ? t('onboarding.plan.opening')
              : t(yearly ? 'onboarding.plan.getPlanYearly' : 'onboarding.plan.getPlan', { plan: plan.name })}
          </button>

          <button
            type="button"
            onClick={() => onDecline(interval)}
            disabled={locked}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-base font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            {busy === 'decline' && (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            )}
            {declineLabel(trialPhase, t)}
          </button>
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          {t('onboarding.plan.checkoutNote')}
        </p>
      </div>

      <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
        {t('onboarding.plan.scanExplain')}
      </p>

      <div className="mt-6 flex items-center justify-between gap-4">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            disabled={locked}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60 motion-reduce:transition-none"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('common.back')}
          </button>
        ) : (
          <span />
        )}

        <button
          type="button"
          onClick={() => onCompare(interval)}
          disabled={locked}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary underline underline-offset-2 transition-opacity hover:opacity-80 disabled:opacity-60 motion-reduce:transition-none"
        >
          {busy === 'compare' && (
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          )}
          {t('onboarding.plan.compare')}
        </button>
      </div>
    </div>
  );
}
