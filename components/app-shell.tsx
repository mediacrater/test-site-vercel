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
// CHANGES (luxury tech redesign): the desktop top bar is gone. Everything it
// held (plan, scans left, light/dark switch, account menu with the extension
// link and Sign out) now sits at the bottom of the sidebar, so app pages keep
// the full screen height. components/app-topbar.tsx is no longer used.
// The mobile strip and menu keep the same items, restyled.

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, LayoutDashboard, History, Settings as SettingsIcon, ClipboardList } from 'lucide-react';
import { AppSidebar } from '@/components/app-sidebar';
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

const EXTENSION_LINK =
  'https://chromewebstore.google.com/detail/mediacrater-ad-compliance/fgekklkpomdcadiaekpigidkimnkjpnf?utm_medium=app_mobile_nav';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/scan-history', label: 'Scan History', icon: History },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
];

const ONBOARDING_NAV_ITEM = { href: '/onboarding', label: 'Onboarding questions', icon: ClipboardList };

export function AppShell({
  userEmail,
  plan = null,
  scansRemaining = null,
  scansPerMonth = null,
  children,
}: {
  userEmail: string | null;
  plan?: string | null;
  scansRemaining?: number | null;
  /** Monthly allowance, for the meter in the sidebar's plan card. Optional. */
  scansPerMonth?: number | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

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
    <div className="flex min-h-screen text-foreground">
      <AppSidebar
        userEmail={userEmail}
        plan={plan}
        scansRemaining={scansRemaining}
        scansPerMonth={scansPerMonth}
        accountLocked={accountLocked}
      />
      <CommandPalette />
      <KeyboardShortcuts />
      <ApiHostClearance />
      <TrialEndedDialog />

      <div className="min-w-0 flex-1">
        <TrialBanner scansRemaining={scansRemaining} />

        {/* Mobile top bar: the sidebar is lg-only */}
        <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-[var(--glass-solid)] px-4 backdrop-blur-xl lg:hidden">
          <Link href="/" className="text-sm font-semibold text-strong">
            Mediacrater
          </Link>
          <div className="flex items-center gap-2">
            {plan && (
              <span className="lux-ghost rounded-full px-2.5 py-1 text-xs font-medium capitalize">
                {plan}
              </span>
            )}
            {scansRemaining !== null && (
              accountLocked ? (
                <span className="rounded-full bg-sev-high-soft px-2.5 py-1 text-xs font-semibold text-sev-high">
                  Action required
                </span>
              ) : (
                <span className="rounded-full bg-primary/10 px-2.5 py-1 font-mono text-xs tabular-nums text-primary">
                  {scansRemaining} left
                </span>
              )
            )}
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-[var(--hover)] hover:text-foreground"
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="space-y-1 border-b border-border bg-[var(--glass-solid)] px-4 py-3 backdrop-blur-xl lg:hidden">
            {mobileNavItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium ${
                    active ? 'bg-[var(--sel)] text-strong' : 'text-muted-foreground hover:bg-[var(--hover)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 space-y-1 border-t border-border pt-2">
              <div className="flex items-center justify-between px-3 py-1">
                {userEmail && <p className="truncate text-xs text-muted-foreground">{userEmail}</p>}
                <ThemeToggle />
              </div>
              <a
                href={EXTENSION_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-[10px] px-3 py-2 text-sm text-muted-foreground hover:bg-[var(--hover)]"
              >
                Get the Chrome extension ↗
              </a>
              <button
                type="button"
                onClick={handleSignOut}
                className="block w-full rounded-[10px] px-3 py-2 text-left text-sm font-medium text-destructive hover:bg-[var(--hover)]"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto max-w-[1200px] px-6 py-10 lg:px-12">{children}</main>
      </div>
    </div>
  );
}
