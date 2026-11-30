'use client';

// components/settings-panel.tsx
//
// Ports the extension's <!-- Settings Panel --> from popup.html/popup.js,
// section by section:
//
//   Account      → kept, fully wired (this is the piece that actually
//                  needed backend wiring — see lib/mediacrater/billing.ts)
//   Appearance   → dropped per instruction (dark mode already lives in
//                  the site header)
//   Shortcuts    → dropped — those keybinds (W/A/S/D) are popup-navigation
//                  shortcuts specific to a small extension popup; on a
//                  full webpage they'd either do nothing or collide with
//                  actual browser/OS shortcuts, so there's no faithful
//                  web equivalent to port
//   Scan History → dropped — the extension's copy here explicitly says
//                  "stored on your device... deleted if you uninstall
//                  the extension," which is only true for the extension's
//                  chrome.storage.local history. The web app's history is
//                  already visible on the dashboard (server-side, shared
//                  with the extension), so this section doesn't map to
//                  anything else it needs to say
//   About        → kept (version dropped — a website doesn't version the
//                  same way a shipped package does), "Rate us" (Chrome
//                  Web Store link) swapped for "Get the Chrome extension"
//                  as a natural cross-promotion in the other direction
//   Language     → new: EN / FR / ES. Sets the app language and the language
//                  AI results are written in (lib/i18n). Saved in this
//                  browser's localStorage.

import React, { useState } from 'react';
import { useAccountLocked } from '@/lib/mediacrater/useAccountLocked';
import { LanguageToggle } from '@/components/language-toggle';
import { useI18n, type TFunction } from '@/lib/i18n/use-i18n';

export interface SettingsProfile {
  plan: string;
  scans_remaining: number;
  subscription_cancel_at?: string | null;
  subscription_renews_at?: string | null;
  billing_interval?: string | null;
  next_scan_grant_at?: string | null;
  scan_grants_left?: number | null;
}

interface SettingsPanelProps {
  userId?: string;
  email?: string;
  profile?: SettingsProfile;
  onSignOut?: () => void;
  onManagePlan?: () => Promise<string>;
}

function formatPlanLabel(profile: SettingsProfile, t: TFunction, locale: string): string {
  const plan = profile.plan || 'free';
  const isPaid = plan !== 'free';
  let label = isPaid ? plan.charAt(0).toUpperCase() + plan.slice(1) : t('settings.planFree');
  if (isPaid && profile.billing_interval === 'year') label = t('settings.planYearly', { plan: label });

  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });

  if (plan === 'free' && profile.subscription_cancel_at) {
    label = t('settings.resets', { plan: label, date: fmt(profile.subscription_cancel_at, { month: 'long', day: 'numeric', year: 'numeric' }) });
  } else if (plan === 'free' && profile.subscription_renews_at) {
    label = t('settings.resets', { plan: label, date: fmt(profile.subscription_renews_at, { month: 'long', day: 'numeric', year: 'numeric' }) });
  } else if (isPaid && profile.subscription_cancel_at) {
    label = t('settings.cancels', { plan: label, date: fmt(profile.subscription_cancel_at, { month: 'short', day: 'numeric', year: 'numeric' }) });
  } else if (isPaid && profile.subscription_renews_at) {
    label = t('settings.renews', { plan: label, date: fmt(profile.subscription_renews_at, { month: 'short', day: 'numeric', year: 'numeric' }) });
  }

  if (isPaid && profile.billing_interval === 'year' && (profile.scan_grants_left ?? 0) > 0 && profile.next_scan_grant_at) {
    label = t('settings.nextScans', { plan: label, date: fmt(profile.next_scan_grant_at, { month: 'short', day: 'numeric', year: 'numeric' }) });
  }

  return label;
}

export function SettingsPanel({
  userId = 'usr_demo123',
  email = 'user@example.com',
  profile = { plan: 'free', scans_remaining: 5 },
  onSignOut,
  onManagePlan,
}: SettingsPanelProps) {
  const [managePlanLoading, setManagePlanLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountLocked = useAccountLocked();
  const { t, locale } = useI18n();
  const isPaid = (profile.plan || 'free') !== 'free';

  async function handleManagePlan() {
    setError(null);
    setManagePlanLoading(true);
    try {
      if (!onManagePlan) {
        throw new Error(t('settings.portalUnavailable'));
      }
      const url = await onManagePlan();
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setError(err.message || t('settings.portalFailed'));
    } finally {
      setManagePlanLoading(false);
    }
  }

  const upgradeUrl = '/buy-scans';

  return (
    <div className="max-w-2xl mx-auto p-4 font-sans text-foreground">
      <h1 className="text-2xl font-bold mb-6">{t('settings.title')}</h1>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
        {/* Account Section */}
        <div className="p-5 border-b border-border">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2.5">
            {t('settings.account')}
          </h3>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('settings.signedInAs')}</span>
              <span className="text-xs text-muted-foreground">{email}</span>
            </div>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('settings.scansRemaining')}</span>
              {accountLocked ? (
                <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                  {t('common.actionRequired')}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t('settings.scansCount', { count: profile.scans_remaining ?? 0 })}
                </span>
              )}
            </div>
            <a
              href={upgradeUrl}
              className="px-4 py-2 text-[13px] font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              {isPaid ? t('settings.changePlan') : t('settings.upgradePlan')}
            </a>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('settings.plan')}</span>
              <span className="text-xs text-muted-foreground">
                {formatPlanLabel(profile, t, locale)}
              </span>
            </div>
            {isPaid && (
              <button
                onClick={handleManagePlan}
                disabled={managePlanLoading}
                className="px-4 py-2 text-[13px] font-semibold rounded-lg border border-border hover:bg-secondary transition-colors disabled:opacity-60"
              >
                {managePlanLoading ? t('common.loading') : t('settings.managePlan')}
              </button>
            )}
          </div>

          <div className="flex justify-between items-center py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('settings.session')}</span>
              <span className="text-xs text-green-600 dark:text-green-400 font-medium">
                {t('settings.active')}
              </span>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-2">
              {error}
            </p>
          )}
        </div>

        {/* Language Section */}
        <div className="p-5 border-b border-border">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2.5">
            {t('language.settingsTitle')}
          </h3>

          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('language.settingsHelp')}</span>
              <span className="text-xs text-muted-foreground">{t('language.settingsNote')}</span>
            </div>
            <LanguageToggle variant="full" className="shrink-0 self-start sm:self-auto" />
          </div>
        </div>

        {/* Shortcuts Section */}
        <div className="p-5 border-b border-border">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2.5">
            {t('settings.shortcuts')}
          </h3>

          <div className="py-2.5 border-b border-border">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{t('settings.keybinds')}</span>
              <span className="text-xs text-muted-foreground">
                {t('settings.keybindsHelp')}
              </span>
            </div>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <span className="text-sm font-medium">{t('settings.mainScreen')}</span>
            <kbd className="px-2.5 py-1 text-xs font-mono font-semibold text-foreground bg-muted border border-border rounded-md shadow-xs">
              W
            </kbd>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <span className="text-sm font-medium">{t('settings.scanHistory')}</span>
            <kbd className="px-2.5 py-1 text-xs font-mono font-semibold text-foreground bg-muted border border-border rounded-md shadow-xs">
              A
            </kbd>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <span className="text-sm font-medium">{t('settings.settings')}</span>
            <kbd className="px-2.5 py-1 text-xs font-mono font-semibold text-foreground bg-muted border border-border rounded-md shadow-xs">
              S
            </kbd>
          </div>

          <div className="flex justify-between items-center py-2.5">
            <span className="text-sm font-medium">{t('settings.darkMode')}</span>
            <kbd className="px-2.5 py-1 text-xs font-mono font-semibold text-foreground bg-muted border border-border rounded-md shadow-xs">
              D
            </kbd>
          </div>
        </div>

        {/* About Section */}
        <div className="p-5">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2.5">
            {t('settings.about')}
          </h3>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <span className="text-sm font-medium">{t('settings.contact')}</span>
            <a
              href="mailto:hello.mediacrater@gmail.com"
              className="text-[13px] font-medium text-primary hover:underline"
            >
              hello.mediacrater@gmail.com
            </a>
          </div>

          <div className="flex justify-between items-center py-2.5 border-b border-border">
            <span className="text-sm font-medium">{t('settings.changelog')}</span>
            <a
              href="/changelog"
              className="text-[13px] font-medium text-primary hover:underline"
            >
              {t('settings.whatsNew')}
            </a>
          </div>

          <div className="flex justify-between items-center py-2.5">
            <span className="text-sm font-medium">{t('settings.alsoChrome')}</span>
            <a
              href="https://chromewebstore.google.com/detail/mediacrater-ad-compliance/fgekklkpomdcadiaekpigidkimnkjpnf"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] font-medium text-primary hover:underline"
            >
              {t('settings.getExtension')}
            </a>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground text-center mt-4">
        {t('settings.note')}
      </p>
    </div>
  );
}

export default function App() {
  return <SettingsPanel />;
}
