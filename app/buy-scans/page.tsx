//app/buy-scans/page.tsx
'use client';

// The web app's own checkout entry point. It is a different route from
// /buy-tokens (which stays as-is for the extension) so it is obvious in
// analytics and in the URL bar which surface a checkout came from.
//
// This page is authenticated: identity comes from the signed-in Supabase
// session, never from a URL parameter. Being signed in IS the gate, and
// create-checkout-webapp enforces it again on the server.
//
// What this version changes (everything else works as before):
//   - tells the truth about deep scans (2 scans each), rollover, trial and cancelling
//   - shows the person's trial status, so "See plans" lands with context
//   - existing subscribers get a confirmation step that spells out what a
//     plan change does (new billing cycle today, old subscription cancelled
//     after the new payment, no credit for unused time)
//   - price per scan, campaign-size hint, one recommended plan
//   - "Manage billing or cancel" for subscribers (billing portal)
//   - bigger tap targets, aria-expanded FAQ, role="alert" errors, working
//     skip link (id="main-content")
//
// CHANGES (onboarding):
//   - the plans, prices and yearly maths moved to lib/mediacrater/plans.ts so
//     the onboarding plan screen shows exactly the same numbers. Nothing about
//     them changed.
//   - the "Recommended" badge goes on the plan the person was recommended in
//     onboarding, when there is one. Everyone else still sees it on
//     RECOMMENDED_PLAN_ID.
//
// CHANGES (language): all text follows the app language (lib/i18n), with an
// EN / FR / ES toggle under the title since this page uses the site header.
// Plan names (Startup, Established...) are product names and stay as is.
// Stripe Checkout picks its own language from the browser.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/header';
import { Check } from 'lucide-react';
import { supabase } from '@/lib/mediacrater/supabaseClient';
import { getBillingPortalUrl } from '@/lib/mediacrater/billing';
import { useTrialState } from '@/lib/mediacrater/useTrialState';
import {
  CURRENCY,
  DEEP_SCAN_COST,
  PLANS,
  deepScans,
  intervalFor,
  perScan,
  yearlyPerMonth,
  yearlyPerScan,
  yearlyPrice,
  type Interval,
  type Plan,
} from '@/lib/mediacrater/plans';
import { refreshOnboardingRow } from '@/lib/onboarding/useOnboardingRow';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LanguageToggle } from '@/components/language-toggle';
import { useDocumentLanguage, useI18n, type TFunction } from '@/lib/i18n/use-i18n';
import type { MessageKey } from '@/lib/i18n/translate';

// ---------------------------------------------------------------------------
// Settings you may want to change
// ---------------------------------------------------------------------------

// CURRENCY and DEEP_SCAN_COST are in lib/mediacrater/plans.ts.

// Most ad campaigns are tested in batches of 3 to 5 ads. Used for the
// "about N campaigns" hint on each plan.
const ADS_PER_CAMPAIGN = 5;

// One plan gets a "Recommended" badge. Set to null to remove it. This is a
// recommendation, not a claim about what other people buy.
const RECOMMENDED_PLAN_ID: string | null = 'established';

const SUPPORT_EMAIL = 'hello.mediacrater@gmail.com';

// Same variables the trial banner uses (set in Vercel).
const TRIAL_DAYS = Number(process.env.NEXT_PUBLIC_TRIAL_DAYS) || 14;
const TRIAL_SCANS = Number(process.env.NEXT_PUBLIC_TRIAL_SCANS) || 5;
const TRIAL_CUTOVER_ISO = process.env.NEXT_PUBLIC_TRIAL_CUTOVER_ISO || '';

// ---------------------------------------------------------------------------
// Plans: PLANS, intervalFor and the yearly price helpers are in
// lib/mediacrater/plans.ts
// ---------------------------------------------------------------------------

// How a plan change is done. Must match decideUpgradePath in the
// create-checkout-webapp function:
//   inplace  = changed on the existing subscription, unused time credited
//   checkout = the Stripe checkout page, new billing period, no credit
//   blocked  = not offered (a yearly plan only goes up to a larger yearly plan)
type ChangeKind = 'inplace' | 'checkout' | 'blocked';

function changeKind(
  currentIndex: number,
  currentInterval: Interval,
  targetIndex: number,
  targetInterval: Interval
): ChangeKind {
  if (currentInterval === 'year') {
    return targetInterval === 'year' && targetIndex > currentIndex ? 'inplace' : 'blocked';
  }
  if (targetInterval === 'month') return targetIndex > currentIndex ? 'inplace' : 'checkout';
  return targetIndex >= currentIndex ? 'inplace' : 'checkout';
}

const campaigns = (plan: Plan) => Math.floor(plan.scans / ADS_PER_CAMPAIGN);

const INCLUDED_IN_EVERY_PLAN: MessageKey[] = [
  'buy.includedItems.scanning',
  'buy.includedItems.platforms',
  'buy.includedItems.timestamps',
  'buy.includedItems.scanTypes',
  'buy.includedItems.audio',
  'buy.includedItems.support',
];

const EXTENSION_FEATURES: MessageKey[] = [
  'buy.extensionItems.downloads',
  'buy.extensionItems.zip',
  'buy.extensionItems.library',
];

function comparisonRows(
  t: TFunction,
  money: (value: string) => string
): { key: string; label: string; value: (plan: Plan) => string }[] {
  return [
    { key: 'priceMonth', label: t('buy.rowPriceMonth'), value: (p) => t('buy.price', { price: p.price }) },
    {
      key: 'priceYear',
      label: t('buy.rowPriceYear'),
      value: (p) => (p.monthlyOnly ? t('buy.monthlyOnly') : t('buy.price', { price: yearlyPrice(p) })),
    },
    { key: 'scansMonth', label: t('buy.rowScansMonth'), value: (p) => String(p.scans) },
    {
      key: 'scansYear',
      label: t('buy.rowScansYear'),
      value: (p) => (p.monthlyOnly ? t('buy.notApplicable') : String(p.scans * 12)),
    },
    { key: 'deep', label: t('buy.rowDeep', { cost: DEEP_SCAN_COST }), value: (p) => t('buy.upTo', { count: deepScans(p) }) },
    { key: 'perScan', label: t('buy.rowPerScan'), value: (p) => t('buy.price', { price: money(perScan(p)) }) },
    {
      key: 'campaigns',
      label: t('buy.rowCampaigns', { ads: ADS_PER_CAMPAIGN }),
      value: (p) => t('buy.about', { count: campaigns(p) }),
    },
  ];
}

// ---------------------------------------------------------------------------
// FAQ (some answers depend on whether the free trial is live)
// ---------------------------------------------------------------------------

function buildFaq(trialLive: boolean, t: TFunction): { question: string; answer: string }[] {
  const items: { question: string; answer: string }[] = [
    {
      question: t('buy.faq.scanQ'),
      answer: t('buy.faq.scanA', { cost: DEEP_SCAN_COST }),
    },
  ];

  if (trialLive) {
    items.push({
      question: t('buy.faq.trialQ'),
      answer: t('buy.faq.trialA', { days: TRIAL_DAYS, scans: TRIAL_SCANS }),
    });
  }

  items.push(
    { question: t('buy.faq.rolloverQ'), answer: t('buy.faq.rolloverA') },
    { question: t('buy.faq.yearlyQ'), answer: t('buy.faq.yearlyA') },
    { question: t('buy.faq.switchQ'), answer: t('buy.faq.switchA') },
    { question: t('buy.faq.cancelQ'), answer: trialLive ? t('buy.faq.cancelATrial') : t('buy.faq.cancelA') },
    { question: t('buy.faq.cardQ'), answer: t('buy.faq.cardA') },
    { question: t('buy.faq.currencyQ'), answer: t('buy.faq.currencyA', { currency: CURRENCY }) },
    { question: t('buy.faq.secureQ'), answer: t('buy.faq.secureA') },
    { question: t('buy.faq.otherQ'), answer: t('buy.faq.otherA', { email: SUPPORT_EMAIL }) }
  );

  return items;
}

function FAQItem({ id, question, answer }: { id: string; question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  const panelId = `${id}-panel`;
  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full flex justify-between items-center py-4 text-left gap-4 min-h-[44px]"
      >
        <span className="font-medium text-sm">{question}</span>
        <span aria-hidden="true" className="text-muted-foreground text-lg flex-shrink-0">
          {open ? '−' : '+'}
        </span>
      </button>
      <div id={panelId} hidden={!open}>
        <p className="text-sm text-muted-foreground pb-4 leading-relaxed">{answer}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trial notice: shown above the plans, only when it helps
// ---------------------------------------------------------------------------

function TrialNotice({
  phase,
  daysLeft,
  endReason,
  scansRemaining,
}: {
  phase: string;
  daysLeft: number | null;
  endReason: string | null;
  scansRemaining: number | null;
}) {
  const { t } = useI18n();

  if (phase === 'trial') {
    const days = daysLeft ?? 0;
    return (
      <div
        role="status"
        className="max-w-2xl mx-auto rounded-lg border border-border bg-primary/10 px-4 py-3 text-center text-sm text-primary"
      >
        {t('buy.trialNotice', {
          days: t('trial.days', { count: days }),
          scans:
            typeof scansRemaining === 'number'
              ? t('buy.trialNoticeScans', { scans: t('trial.scans', { count: scansRemaining }) })
              : '',
        })}
      </div>
    );
  }

  if (phase === 'ended') {
    return (
      <div
        role="status"
        className="max-w-2xl mx-auto rounded-lg border border-[#fde68a] dark:border-[#4d2900] bg-amber-100 dark:bg-transparent px-4 py-3 text-center text-sm text-amber-700 dark:text-[#fbbf24]"
      >
        {endReason === 'linked'
          ? t('buy.trialLinked')
          : t('buy.trialEnded')}
      </div>
    );
  }

  return null;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function BuyScansPage() {
  const router = useRouter();
  const { t, language, formatNumber } = useI18n();
  useDocumentLanguage();
  // "0.50" -> "0.50" / "0,50" (the plan helpers return fixed-point strings).
  const money = (value: string) =>
    formatNumber(Number(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [loading, setLoading] = useState(true);
  const [currentPlan, setCurrentPlan] = useState<string>('free');
  const [scansRemaining, setScansRemaining] = useState<number | null>(null);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<Plan | null>(null);
  const [pendingInterval, setPendingInterval] = useState<Interval>('month');
  // What the visitor is looking at, and (for subscribers) what they are on now.
  const [selectedInterval, setSelectedInterval] = useState<Interval>('month');
  const [currentInterval, setCurrentInterval] = useState<Interval>('month');
  const [error, setError] = useState<string | null>(null);
  // Set when a bank needs 3D Secure and an in-place upgrade is not possible.
  const [fallbackCheckoutUrl, setFallbackCheckoutUrl] = useState<string | null>(null);
  // Onboarding: the plan this person was recommended, if they answered the
  // questions. Falls back to the site-wide default.
  const [recommendedPlanId, setRecommendedPlanId] = useState<string | null>(RECOMMENDED_PLAN_ID);
  const trial = useTrialState(scansRemaining);

  useEffect(() => {
    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/signin');
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('plan, scans_remaining, billing_interval')
        .eq('id', session.user.id)
        .single();
      setCurrentPlan(profile?.plan || 'free');
      if (profile?.billing_interval === 'year') {
        setCurrentInterval('year');
        setSelectedInterval('year');
      }
      setScansRemaining(typeof profile?.scans_remaining === 'number' ? profile.scans_remaining : null);
      setLoading(false);

      // Onboarding: after the page is usable, so a slow or failed read never
      // holds it up. refreshOnboardingRow() never throws and does nothing
      // when onboarding is switched off.
      const onboarding = await refreshOnboardingRow();
      const recommended = onboarding.row?.recommended_plan;
      if (recommended && PLANS.some((p) => p.id === recommended)) {
        setRecommendedPlanId(recommended);
      }
    };
    init();
  }, [router]);

  const isSubscriber = currentPlan !== 'free';
  const currentIndex = PLANS.findIndex((p) => p.id === currentPlan);

  // Evaluated on render (not at build time): the cancel answer changes after the cutover.
  const cutoverTime = Date.parse(TRIAL_CUTOVER_ISO);
  const trialLive = Number.isFinite(cutoverTime) && Date.now() >= cutoverTime;
  const faqItems = buildFaq(trialLive, t);
  const comparison = comparisonRows(t, money);

  // Bigger plan = upgraded in place (credit for unused time). Smaller plan = checkout page, no credit.
  const pendingIndex = pendingPlan ? PLANS.findIndex((p) => p.id === pendingPlan.id) : -1;
  const pendingKind: ChangeKind =
    pendingPlan !== null && currentIndex >= 0
      ? changeKind(currentIndex, currentInterval, pendingIndex, pendingInterval)
      : 'checkout';
  const pendingIsUpgrade = pendingKind === 'inplace';
  const pendingYearly = pendingInterval === 'year';
  let pendingTitle = t('buy.switchPlanTitle');
  if (pendingPlan) {
    const vars = { plan: pendingPlan.name };
    pendingTitle =
      pendingIsUpgrade && pendingIndex === currentIndex
        ? t('buy.switchToYearlyTitle', vars)
        : pendingIsUpgrade
          ? t(pendingYearly ? 'buy.upgradeYearlyTitle' : 'buy.upgradeTitle', vars)
          : t(pendingYearly ? 'buy.switchYearlyTitle' : 'buy.switchTitle', vars);
  }

  const handleSubscribe = async (planId: string, planInterval: Interval) => {
    setError(null);
    setFallbackCheckoutUrl(null);
    setLoadingPlan(planId);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.push('/signin');
        return;
      }

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-checkout-webapp`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ plan: planId, interval: planInterval }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        // The bank wants extra confirmation, which an in-place upgrade cannot
        // collect. The server hands back a ready checkout link to offer.
        if (data.code === 'needs_authentication' && typeof data.checkoutUrl === 'string') {
          setFallbackCheckoutUrl(data.checkoutUrl);
        }
        // Server text is English; in other languages show the translated message.
        throw new Error(language === 'en' && data.error ? data.error : t('buy.checkoutFailed'));
      }
      window.location.href = data.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.somethingWrong'));
      setLoadingPlan(null);
      setPendingPlan(null);
    }
  };

  // Free accounts go straight to checkout. Subscribers see what a switch does first.
  const handlePlanClick = (plan: Plan) => {
    if (isSubscriber) {
      setError(null);
      setFallbackCheckoutUrl(null);
      setPendingInterval(intervalFor(plan, selectedInterval));
      setPendingPlan(plan);
    } else {
      handleSubscribe(plan.id, intervalFor(plan, selectedInterval));
    }
  };

  const handleManageBilling = async () => {
    setError(null);
    setPortalLoading(true);
    try {
      const url = await getBillingPortalUrl();
      window.location.href = url;
    } catch (err: unknown) {
      setError(err instanceof Error && language === 'en' ? err.message : t('buy.portalFailed'));
      setPortalLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p role="status" className="text-muted-foreground font-medium">
          {t('buy.loading')}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main id="main-content" className="max-w-6xl mx-auto px-4 pt-32 pb-16 space-y-12">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold">{t('buy.title')}</h1>
          {/* data-verse: Romans 8:28 */}
          <p data-verse="Romans 8:28" className="text-muted-foreground text-sm">
            {t('buy.subtitle')}
          </p>
          <div className="flex justify-center pt-1">
            <LanguageToggle />
          </div>
        </div>

        <TrialNotice
          phase={trial.phase}
          daysLeft={trial.daysLeft}
          endReason={trial.endReason}
          scansRemaining={scansRemaining}
        />

        {error && (
          <div
            role="alert"
            className="max-w-md mx-auto p-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 text-sm text-red-800 dark:text-red-400 text-center"
          >
            {error}
            {fallbackCheckoutUrl && (
              <div className="pt-2">
                <a
                  href={fallbackCheckoutUrl}
                  className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  {t('buy.continueCheckout')}
                </a>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-center">
          <div
            role="group"
            aria-label={t('buy.billingPeriod')}
            className="inline-flex rounded-full border border-border bg-card p-1"
          >
            {(['month', 'year'] as Interval[]).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={selectedInterval === option}
                onClick={() => setSelectedInterval(option)}
                className={`min-h-[44px] px-5 rounded-full text-sm font-semibold transition-colors ${
                  selectedInterval === option
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground/70 hover:text-foreground'
                }`}
              >
                {option === 'month' ? t('buy.monthly') : t('buy.yearly')}
                {option === 'year' && (
                  <span className="ml-2 text-[11px] font-bold uppercase tracking-wide opacity-90">
                    {t('buy.twoMonthsFree')}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {isSubscriber && currentInterval === 'year' && (
          <div
            role="status"
            className="max-w-2xl mx-auto rounded-lg border border-border bg-primary/10 px-4 py-3 text-center text-sm text-primary"
          >
            {t('buy.yearlyNotice', { email: SUPPORT_EMAIL })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PLANS.map((plan, index) => {
            const planInterval = intervalFor(plan, selectedInterval);
            const isCurrent = isSubscriber && plan.id === currentPlan && planInterval === currentInterval;
            const isRecommended = plan.id === recommendedPlanId && !isCurrent;
            const kind: ChangeKind =
              isSubscriber && currentIndex >= 0
                ? changeKind(currentIndex, currentInterval, index, planInterval)
                : 'checkout';
            const isBlocked = isSubscriber && kind === 'blocked' && !isCurrent;

            let label = t(
              planInterval === 'year'
                ? 'buy.getPlanYearly'
                : plan.monthlyOnly && selectedInterval === 'year'
                  ? 'buy.getPlanMonthly'
                  : 'buy.getPlan',
              { plan: plan.name }
            );
            if (isSubscriber) {
              if (kind === 'inplace') {
                label = index === currentIndex ? t('buy.switchYearly') : t('buy.upgradeTo', { plan: plan.name });
              } else {
                label = t('buy.switchTo', { plan: plan.name });
              }
            }
            if (isBlocked) label = t('buy.endOfYear');
            if (loadingPlan === plan.id) label = t('buy.redirecting');
            if (isCurrent) label = t('buy.currentPlan');

            return (
              <div
                key={plan.id}
                className={`relative rounded-xl border p-5 flex flex-col ${
                  isCurrent
                    ? 'border-primary bg-primary/5'
                    : isRecommended
                      ? 'border-primary bg-card shadow-md ring-1 ring-primary/30'
                      : 'border-border bg-card'
                }`}
              >
                {isRecommended && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-primary-foreground">
                    {t('buy.recommended')}
                  </span>
                )}
                <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-1">{plan.name}</h2>
                {planInterval === 'year' ? (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold">{t('buy.price', { price: yearlyPrice(plan) })}</span>
                      <span className="text-xs text-muted-foreground">{t('buy.perYear', { currency: CURRENCY })}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {t('buy.yearlyPerMonth', { price: money(yearlyPerMonth(plan)) })}
                    </p>
                    <p className="text-xs text-muted-foreground mb-3">{t('buy.perScan', { price: money(yearlyPerScan(plan)) })}</p>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold">{t('buy.price', { price: plan.price })}</span>
                      <span className="text-xs text-muted-foreground">{t('buy.perMonth', { currency: CURRENCY })}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">{t('buy.perScan', { price: money(perScan(plan)) })}</p>
                  </>
                )}
                {plan.monthlyOnly && selectedInterval === 'year' && (
                  <p className="text-xs font-semibold text-muted-foreground mb-1">{t('buy.monthlyOnlyBilling')}</p>
                )}
                <p className="text-xs text-muted-foreground mb-4">{t(`buy.planDescriptions.${plan.id}`)}</p>
                <ul className="space-y-1.5 mb-5 text-xs">
                  {planInterval === 'year' ? (
                    <>
                      <li className="font-semibold">{t('buy.scansEveryMonth', { count: plan.scans })}</li>
                      <li className="text-muted-foreground">
                        {t('buy.scansPerYear', { count: plan.scans * 12 })}
                      </li>
                    </>
                  ) : (
                    <li className="font-semibold">{t('buy.scansPerMonth', { count: plan.scans })}</li>
                  )}
                  <li className="text-muted-foreground">
                    {t('buy.deepScans', { count: deepScans(plan), cost: DEEP_SCAN_COST })}
                  </li>
                  <li className="text-muted-foreground">
                    {t('buy.campaigns', { count: campaigns(plan), ads: ADS_PER_CAMPAIGN })}
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => handlePlanClick(plan)}
                  disabled={isCurrent || isBlocked || loadingPlan !== null || portalLoading}
                  className={`mt-auto w-full min-h-[44px] py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    isCurrent
                      ? 'bg-muted text-muted-foreground border border-border'
                      : 'bg-primary text-primary-foreground hover:bg-primary/90'
                  }`}
                >
                  {label}
                </button>
              </div>
            );
          })}
        </div>

        {isSubscriber && (
          <div className="text-center">
            <button
              type="button"
              onClick={handleManageBilling}
              disabled={portalLoading || loadingPlan !== null}
              className="min-h-[44px] px-4 text-sm font-medium text-primary underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
            >
              {portalLoading ? t('buy.opening') : t('buy.manageBilling')}
            </button>
          </div>
        )}

        <section aria-labelledby="compare-heading" className="space-y-4">
          <h2 id="compare-heading" className="text-xl font-bold text-center">
            {t('buy.compare')}
          </h2>
          <div className="rounded-2xl border border-border shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-sm">
                <thead>
                  <tr className="bg-card">
                    <th scope="col" className="px-6 py-3 text-left border-r border-b border-border">
                      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                        {t('buy.planColumn')}
                      </span>
                    </th>
                    {PLANS.map((plan) => (
                      <th
                        key={plan.id}
                        scope="col"
                        className="px-4 py-3 text-center border-r last:border-r-0 border-b border-border"
                      >
                        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                          {plan.name}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((row, rowIdx) => (
                    <tr key={row.key} className={rowIdx % 2 === 0 ? 'bg-card' : 'bg-secondary/40'}>
                      <th scope="row" className="px-6 py-3 text-left border-r border-border font-medium text-foreground/80">
                        {row.label}
                      </th>
                      {PLANS.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-4 py-3 text-center border-r last:border-r-0 border-border font-medium text-foreground"
                        >
                          {row.value(plan)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section aria-labelledby="included-heading" className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 id="included-heading" className="text-xl font-bold text-center mb-6">
            {t('buy.included')}
          </h2>
          <div className="grid gap-8 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">{t('buy.scanning')}</h3>
              <ul className="space-y-2">
                {INCLUDED_IN_EVERY_PLAN.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <Check className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-500" strokeWidth={2.5} aria-hidden="true" />
                    <span>{t(item)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-primary mb-1">{t('buy.extensionFeatures')}</h3>
              <p className="text-xs text-muted-foreground mb-3">{t('buy.extensionIncluded')}</p>
              <ul className="space-y-2">
                {EXTENSION_FEATURES.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm">
                    <Check className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-500" strokeWidth={2.5} aria-hidden="true" />
                    <span>{t(item)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <p className="text-center text-xs text-muted-foreground flex items-center justify-center gap-2 flex-wrap">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-3 h-3"
            aria-hidden="true"
          >
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          {t('buy.secureStripe')}
          <span aria-hidden="true" className="text-border">·</span>
          {t('buy.cancelAnytime')}
          <span aria-hidden="true" className="text-border">·</span>
          {t('buy.pricesIn', { currency: CURRENCY })}
        </p>

        <section aria-labelledby="faq-heading" className="max-w-2xl mx-auto bg-card border border-border rounded-2xl p-8">
          <h2 id="faq-heading" className="text-xl font-bold mb-2">
            {t('buy.faqTitle')}
          </h2>
          <div className="mt-4">
            {faqItems.map((item, i) => (
              <FAQItem key={`faq-${i}`} id={`faq-${i}`} question={item.question} answer={item.answer} />
            ))}
          </div>
        </section>
      </main>

      <Dialog
        open={pendingPlan !== null}
        onOpenChange={(next) => {
          if (!next && loadingPlan === null) setPendingPlan(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{pendingTitle}</DialogTitle>
            <DialogDescription>
              {pendingIsUpgrade ? t('buy.readUpgrade') : t('buy.readSwitch')}
            </DialogDescription>
          </DialogHeader>
          {pendingPlan && (
            <ul className="list-disc pl-5 space-y-2 text-sm text-foreground">
              <li>
                {pendingYearly
                  ? t('buy.dialogYearlyPrice', {
                      plan: pendingPlan.name,
                      price: yearlyPrice(pendingPlan),
                      currency: CURRENCY,
                      perMonth: money(yearlyPerMonth(pendingPlan)),
                      scans: pendingPlan.scans,
                    })
                  : t('buy.dialogMonthlyPrice', {
                      plan: pendingPlan.name,
                      price: pendingPlan.price,
                      currency: CURRENCY,
                      scans: pendingPlan.scans,
                    })}
              </li>
              <li>{pendingYearly ? t('buy.dialogStartsYear') : t('buy.dialogStarts')}</li>
              {pendingYearly ? (
                <li>{t('buy.dialogYearlyScans', { scans: pendingPlan.scans })}</li>
              ) : (
                <li>{t('buy.dialogMonthlyScans', { scans: pendingPlan.scans })}</li>
              )}
              <li>{t('buy.dialogReplaced')}</li>
              {pendingIsUpgrade ? (
                <>
                  <li>{t('buy.dialogCredit', { plan: pendingPlan.name })}</li>
                  <li>{t('buy.dialogNotTwice')}</li>
                  <li>{t('buy.dialogBank')}</li>
                </>
              ) : (
                <>
                  <li>{t('buy.dialogCancelled')}</li>
                  <li>{t('buy.dialogNoCredit')}</li>
                </>
              )}
            </ul>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPendingPlan(null)}
              disabled={loadingPlan !== null}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-border text-sm font-semibold hover:bg-secondary transition-colors disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => pendingPlan && handleSubscribe(pendingPlan.id, pendingInterval)}
              disabled={loadingPlan !== null}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {loadingPlan !== null
                ? pendingIsUpgrade ? t('buy.upgrading') : t('buy.redirecting')
                : pendingIsUpgrade ? t('buy.upgradePay') : t('buy.continueToCheckout')}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
