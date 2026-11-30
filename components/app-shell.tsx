'use client';

// components/app-shell.tsx
//
// Sidebar (nav) + top bar (scan count, dark mode, account) together —
// the standard combo, not an either/or. CommandPalette and
// KeyboardShortcuts mount once here so every page under the shell gets
// both automatically without wiring them individually.
//
// Mobile: sidebar and top bar are both desktop-only (lg: breakpoint).
// Below that, a single compact strip covers navigation + scan count +
// account in one hamburger panel — full parity, just consolidated for
// the smaller screen instead of two separate desktop-style bars stacked
// on top of each other.
//
// CHANGES (tab close guard): useScanLeaveGuard() lives here so the
// "Leave site?" prompt protects an active scan on every app page, not just
// the Dashboard (scans keep running while you browse Scan History/Settings).
//
// CHANGES (onboarding): the mobile menu gets the same "Onboarding questions"
// item the desktop sidebar has (components/app-sidebar.tsx), under the same
// rule: shown until onboarding is completed.
//
// CHANGES (language): every app page renders inside this shell, so it sets
// <html lang> to the chosen app language (useDocumentLanguage) and the mobile
// menu gets the EN / FR / ES toggle next to the theme toggle.

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, LayoutDashboard, History, Settings as SettingsIcon, ClipboardList } from 'lucide-react';
import { AppSidebar } from '@/components/app-sidebar';
import { AppTopBar } from '@/components/app-topbar';
import { useAccountLocked } from '@/lib/mediacrater/useAccountLocked';
import { CommandPalette } from '@/components/command-palette';
import { KeyboardShortcuts } from '@/components/keyboard-shortcuts';
import { ThemeToggle } from '@/components/theme-toggle';
import { supabase } from '@/lib/mediacrater/supabaseClient';
import { ApiHostClearance } from './ApiHostClearance';
import { useScanLeaveGuard } from '@/hooks/use-scan-leave-guard';
import { TrialBanner } from '@/components/trial-banner';
import { TrialEndedDialog } from '@/components/trial-ended-dialog';
import { shouldShowOnboardingNavItem, useOnboardingRow } from '@/lib/onboarding/useOnboardingRow';
import { LanguageToggle } from '@/components/language-toggle';
import { useDocumentLanguage, useI18n } from '@/lib/i18n/use-i18n';
import type { MessageKey } from '@/lib/i18n/translate';

const EXTENSION_LINK =
  'https://chromewebstore.google.com/detail/mediacrater-ad-compliance/fgekklkpomdcadiaekpigidkimnkjpnf?utm_medium=app_mobile_nav';

const NAV_ITEMS: { href: string; labelKey: MessageKey; icon: typeof LayoutDashboard }[] = [
  { href: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/scan-history', labelKey: 'nav.scanHistory', icon: History },
  { href: '/settings', labelKey: 'nav.settings', icon: SettingsIcon },
];

const ONBOARDING_NAV_ITEM = { href: '/onboarding', labelKey: 'nav.onboardingQuestions' as MessageKey, icon: ClipboardList };

export function AppShell({
  userEmail,
  plan = null,
  scansRemaining = null,
  children,
}: {
  userEmail: string | null;
  plan?: string | null;
  scansRemaining?: number | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { t } = useI18n();

  useDocumentLanguage();
  useScanLeaveGuard();
  const accountLocked = useAccountLocked();
  const onboarding = useOnboardingRow();
  // Mobile menu: Dashboard, Scan History, (Onboarding questions), Settings.
  const mobileNavItems = shouldShowOnboardingNavItem(onboarding)
    ? [...NAV_ITEMS.slice(0, 2), ONBOARDING_NAV_ITEM, ...NAV_ITEMS.slice(2)]
    : NAV_ITEMS;

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push('/signin');
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <AppSidebar />
      <CommandPalette />
      <KeyboardShortcuts />
      <ApiHostClearance />
      <TrialEndedDialog />

      <div className="flex-1 min-w-0">
        <AppTopBar userEmail={userEmail} plan={plan} scansRemaining={scansRemaining} accountLocked={accountLocked} />
        <TrialBanner scansRemaining={scansRemaining} />

        {/* Mobile top bar — sidebar + desktop top bar are both lg:-only */}
        <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between h-14 px-4 border-b border-border bg-background/95 backdrop-blur-sm">
          <Link href="/" className="font-bold text-sm">
            Mediacrater
          </Link>
          <div className="flex items-center gap-2">
            {plan && (
              <span className="text-xs font-medium text-foreground border border-border rounded-full px-2 py-1 capitalize">
                {plan === 'free' ? t('settings.planFree') : plan}
              </span>
            )}
            {scansRemaining !== null && (
              accountLocked ? (
                <span className="text-xs font-semibold px-2 py-1 rounded-full bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                  {t('common.actionRequired')}
                </span>
              ) : (
                <span className="font-mono text-xs tabular-nums px-2 py-1 rounded-full bg-primary/10 text-primary">
                  {t('topbar.mobileLeft', { count: scansRemaining })}
                </span>
              )
            )}
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="p-2 text-muted-foreground hover:text-foreground"
              aria-label={mobileNavOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="lg:hidden border-b border-border bg-background px-4 py-3 space-y-1">
            {mobileNavItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-secondary'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t(item.labelKey)}
                </Link>
              );
            })}
            <div className="pt-2 mt-2 border-t border-border space-y-1">
              <div className="flex items-center justify-between px-3 py-1">
                {userEmail && <p className="text-xs text-muted-foreground truncate">{userEmail}</p>}
                <ThemeToggle />
              </div>
              <div className="flex items-center justify-between px-3 py-1">
                <span className="text-xs text-muted-foreground">{t('language.label')}</span>
                <LanguageToggle />
              </div>
              <a
                href={EXTENSION_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="block px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-secondary"
              >
                {t('common.getExtension')}
              </a>
              <button
                type="button"
                onClick={handleSignOut}
                className="block w-full text-left px-3 py-2 rounded-lg text-sm text-red-600 dark:text-red-400 hover:bg-secondary"
              >
                {t('common.signOut')}
              </button>
            </div>
          </div>
        )}

        <main className="max-w-[1200px] mx-auto px-6 lg:px-10 py-10">{children}</main>
      </div>
    </div>
  );
}
