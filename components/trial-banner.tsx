//components/trial-banner.tsx
'use client';

// Slim bar under the top bar:
//   - trial running:   "Free trial: 12 days left · 4 scans left"
//   - trial over:      "Your free trial has ended. Subscribe to keep scanning."
//   - before cutover:  the announcement of the change, shown to free accounts
//                      from the day you set NEXT_PUBLIC_TRIAL_CUTOVER_ISO
//
// Env (set in Vercel, then redeploy):
//   NEXT_PUBLIC_TRIAL_CUTOVER_ISO  e.g. 2026-11-30T09:00:00-05:00  (announcement day onward)
//   NEXT_PUBLIC_TRIAL_DAYS         default 14
//   NEXT_PUBLIC_TRIAL_SCANS        default 5
// These only change the wording. The real values live in the trial_config
// table; keep them the same.
//
// CHANGES (language): wording and the date follow the app language (lib/i18n).

import Link from 'next/link';
import { useTrialState } from '@/lib/mediacrater/useTrialState';
import { useI18n } from '@/lib/i18n/use-i18n';

const TRIAL_DAYS = Number(process.env.NEXT_PUBLIC_TRIAL_DAYS) || 14;
const TRIAL_SCANS = Number(process.env.NEXT_PUBLIC_TRIAL_SCANS) || 5;
const CUTOVER_ISO = process.env.NEXT_PUBLIC_TRIAL_CUTOVER_ISO || '';

const AMBER =
  'bg-amber-100 dark:bg-transparent text-amber-700 dark:text-[#fbbf24] border-b border-[#fde68a] dark:border-[#4d2900]';
const NEUTRAL = 'bg-primary/10 text-primary border-b border-border';

function Bar({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      className={`${className} flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 px-5 text-xs font-semibold tracking-[0.2px] text-center`}
    >
      {children}
    </div>
  );
}

export function TrialBanner({ scansRemaining }: { scansRemaining?: number | null }) {
  const trial = useTrialState(scansRemaining);
  const { t, locale } = useI18n();

  if (trial.phase === 'trial') {
    return (
      <Bar className={NEUTRAL}>
        <span>
          {t('trial.running', { days: t('trial.days', { count: trial.daysLeft ?? 0 }) })}
          {typeof scansRemaining === 'number'
            ? t('trial.runningScans', { scans: t('trial.scans', { count: scansRemaining }) })
            : ''}
        </span>
        <Link href="/buy-scans" className="underline underline-offset-2">
          {t('common.seePlans')}
        </Link>
      </Bar>
    );
  }

  if (trial.phase === 'ended') {
    return (
      <Bar className={AMBER}>
        <span>
          {trial.endReason === 'linked' ? t('trial.linkedUsed') : t('trial.ended')}{' '}
          {t('trial.subscribe')}
        </span>
        <Link href="/buy-scans" className="underline underline-offset-2">
          {t('common.seePlans')}
        </Link>
      </Bar>
    );
  }

  if (trial.phase === 'none' && CUTOVER_ISO) {
    const cutover = new Date(CUTOVER_ISO);
    if (!Number.isNaN(cutover.getTime()) && cutover.getTime() > Date.now()) {
      const date = cutover.toLocaleDateString(locale, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
      return (
        <Bar className={NEUTRAL}>
          <span>{t('trial.announcement', { date, days: TRIAL_DAYS, scans: TRIAL_SCANS })}</span>
          <Link href="/buy-scans" className="underline underline-offset-2">
            {t('common.seePlans')}
          </Link>
        </Bar>
      );
    }
  }

  return null;
}
