'use client';

// components/app-sidebar.tsx
//
// The app's desktop sidebar (lg and up), "luxury tech" design.
//
// It now also holds what used to be in the top bar (components/app-topbar.tsx):
// the plan, the scans-left count, the light/dark switch and the account menu
// (Get the Chrome extension, Sign out). Nothing was removed, only moved.
//
// Kept as before:
//   - "Onboarding" appears under "Video tutorial" until onboarding is
//     completed (same rule as before: shouldShowOnboardingNavItem).
//   - The Dashboard link shows the scan status: one spinner / check / cross for
//     a single scan, and one icon per creative for a batch (spinner, pause while
//     queued or cooling down, check, cross), so someone browsing another page
//     can see when the batch is done.
//   - data-tour attributes for the interactive tour: nav-history,
//     nav-settings, and account-menu (now on the account button down here).
//   - The logo images are unchanged (header-logo.png / header-logo-dark.png).

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useEffect, useId, useRef, useState } from 'react';

import {
  ArrowUpRight,
  CheckCircle2,
  ChevronUp,
  Loader2,
  LogOut,
  Pause,
  Puzzle,
  XCircle,
} from 'lucide-react';

import { ThemeToggle } from '@/components/theme-toggle';
import { supabase } from '@/lib/mediacrater/supabaseClient';
import {
  shouldShowOnboardingNavItem,
  useOnboardingRow,
} from '@/lib/onboarding/useOnboardingRow';
import {
  useBackgroundScanState,
  type BackgroundScanState,
} from '@/lib/mediacrater/backgroundScanStore';

const EXTENSION_LINK =
  'https://chromewebstore.google.com/detail/mediacrater-ad-compliance/fgekklkpomdcadiaekpigidkimnkjpnf?utm_medium=app_topbar';

interface NavItem {
  href: string;
  label: string;
  /** Opens in a new tab. */
  external?: boolean;
  /** Name the interactive tour uses to find this link (lib/onboarding/tour.ts). */
  tour?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/scan-history', label: 'Scan History', tour: 'nav-history' },
  {
    href: 'https://www.youtube.com/watch?v=t8k6-XgiBig&utm_source=dashboard',
    label: 'Video tutorial',
    external: true,
  },
  { href: '/settings', label: 'Settings', tour: 'nav-settings' },
];

// Shown only until onboarding is completed. Sits right after "Video tutorial".
const ONBOARDING_NAV_ITEM: NavItem = { href: '/onboarding', label: 'Onboarding' };

function DashboardScanStatus({ scan }: { scan: BackgroundScanState }) {
  if ((scan.batchItems?.length ?? 0) > 1) {
    return (
      <span className="ml-auto inline-flex items-center gap-1" aria-label="Batch scan status">
        {(scan.batchItems ?? []).map((item) => {
          if (item.status === 'processing') {
            return (
              <Loader2
                key={item.creativeId}
                className="h-3.5 w-3.5 animate-spin text-primary"
                aria-label={`Batch position ${item.batchPosition} processing`}
              />
            );
          }

          if (item.status === 'success') {
            return (
              <CheckCircle2
                key={item.creativeId}
                className="h-3.5 w-3.5 text-sev-low"
                aria-label={`Batch position ${item.batchPosition} complete`}
              />
            );
          }

          if (item.status === 'error') {
            return (
              <XCircle
                key={item.creativeId}
                className="h-3.5 w-3.5 text-sev-high"
                aria-label={`Batch position ${item.batchPosition} failed`}
              />
            );
          }

          return (
            <Pause
              key={item.creativeId}
              className={item.status === 'cooldown' ? 'h-3.5 w-3.5 text-sev-medium' : 'h-3.5 w-3.5 text-subtle'}
              aria-label={
                item.status === 'cooldown'
                  ? `Batch position ${item.batchPosition} waiting for cooldown`
                  : `Batch position ${item.batchPosition} queued`
              }
            />
          );
        })}
      </span>
    );
  }

  if (scan.status === 'preparing' || scan.status === 'running') {
    return (
      <span className="ml-auto inline-flex items-center text-primary" title="Scan in progress" aria-label="Scan in progress">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      </span>
    );
  }

  if (scan.status === 'completed') {
    return (
      <span className="ml-auto inline-flex items-center text-sev-low" title="Scan complete" aria-label="Scan complete">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }

  if (scan.status === 'error') {
    return (
      <span className="ml-auto inline-flex items-center text-sev-high" title="Scan failed" aria-label="Scan failed">
        <XCircle className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }

  return null;
}

function planLabel(plan: string | null): string | null {
  if (!plan) return null;
  if (plan === 'free') return 'Free trial';
  return `${plan.charAt(0).toUpperCase()}${plan.slice(1)} plan`;
}

export function AppSidebar({
  userEmail = null,
  plan = null,
  scansRemaining = null,
  scansPerMonth = null,
  accountLocked = false,
}: {
  userEmail?: string | null;
  plan?: string | null;
  scansRemaining?: number | null;
  scansPerMonth?: number | null;
  accountLocked?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const backgroundScan = useBackgroundScanState();
  const onboarding = useOnboardingRow();

  const navItems: NavItem[] = shouldShowOnboardingNavItem(onboarding)
    ? NAV_ITEMS.flatMap((item) => (item.label === 'Video tutorial' ? [item, ONBOARDING_NAV_ITEM] : [item]))
    : NAV_ITEMS;

  useEffect(() => setMounted(true), []);

  // Outside click and Escape close the account menu.
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  async function handleSignOut() {
    setMenuOpen(false);
    await supabase.auth.signOut();
    router.push('/signin');
  }

  const logoSrc = mounted && resolvedTheme === 'dark' ? '/images/header-logo-dark.png' : '/images/header-logo.png';
  const label = planLabel(plan);
  const isFree = plan === 'free';
  const meterPercent =
    scansRemaining !== null && scansPerMonth && scansPerMonth > 0
      ? Math.max(0, Math.min(100, Math.round((scansRemaining / scansPerMonth) * 100)))
      : null;
  const initial = userEmail?.trim().charAt(0).toUpperCase() || '?';

  return (
    <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-[18px] pb-5 pt-7 backdrop-blur-xl lg:flex">
      <Link href="/" className="flex items-center gap-2.5 rounded-lg px-3 text-strong" aria-label="Mediacrater home">
        <Image src={logoSrc} alt="" width={28} height={28} className="h-7 w-7" />
        <span className="text-[17px] font-semibold tracking-[-0.01em]">Mediacrater</span>
      </Link>

      <nav aria-label="App" className="mt-11">
        <ul className="flex flex-col gap-0.5">
          {navItems.map((item) => {
            const active = !item.external && pathname === item.href;
            const className = `flex h-11 items-center gap-3 rounded-[10px] px-3 text-sm transition-colors ${
              active
                ? 'bg-[var(--sel)] font-medium text-strong'
                : 'text-muted-foreground hover:bg-[var(--hover)] hover:text-strong'
            }`;

            if (item.external) {
              return (
                <li key={item.href}>
                  <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
                    <span className="flex-1">{item.label}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              );
            }

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={className}
                  data-tour={item.tour}
                  aria-current={active ? 'page' : undefined}
                >
                  <span className="flex-1">{item.label}</span>
                  {item.href === '/dashboard' && <DashboardScanStatus scan={backgroundScan} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {label && (
        <div className="lux-glass mt-auto rounded-2xl p-[18px] [background:radial-gradient(120%_120%_at_0%_0%,var(--glow-1),transparent_60%),var(--glass)]">
          <p className="text-[13px] text-muted-foreground">{label}</p>
          {scansRemaining !== null &&
            (accountLocked ? (
              <p className="mt-1.5 text-[15px] font-semibold text-sev-high">Action required</p>
            ) : (
              <p className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-strong tabular-nums">
                {scansRemaining}{' '}
                <span className="text-[13px] font-normal tracking-normal text-muted-foreground">
                  {scansPerMonth ? `of ${scansPerMonth} scans left` : scansRemaining === 1 ? 'scan left' : 'scans left'}
                </span>
              </p>
            ))}
          {meterPercent !== null && !accountLocked && (
            <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-[var(--track)]">
              <div className="h-full bg-[linear-gradient(90deg,#4c8dff,#9dbbff)]" style={{ width: `${meterPercent}%` }} />
            </div>
          )}
          <Link href="/buy-scans" className="mt-3 inline-block text-[13px] font-medium text-link hover:underline">
            {isFree ? 'See plans' : 'Manage plan'}
          </Link>
        </div>
      )}

      <div className={`relative flex items-center gap-1.5 ${label ? 'mt-4' : 'mt-auto'}`} ref={menuRef}>
        {userEmail ? (
          <button
            type="button"
            data-tour="account-menu"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-[var(--hover)] hover:text-strong"
          >
            <span
              aria-hidden="true"
              className="bg-primary flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-semibold"
            >
              {initial}
            </span>
            <span className="min-w-0 flex-1 truncate">{userEmail}</span>
            <ChevronUp
              className={`h-4 w-4 shrink-0 transition-transform duration-200 ${menuOpen ? '' : 'rotate-180'}`}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="flex-1" />
        )}
        <ThemeToggle className="shrink-0" />

        <div
          id={menuId}
          role="menu"
          hidden={!menuOpen}
          className="absolute inset-x-0 bottom-14 z-50 rounded-[14px] border border-[var(--glass-border)] bg-popover p-1.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.6)]"
        >
          <a
            role="menuitem"
            href={EXTENSION_LINK}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMenuOpen(false)}
            className="flex h-[42px] items-center gap-2.5 rounded-[9px] px-3 text-sm text-foreground transition-colors hover:bg-[var(--hover)]"
          >
            <Puzzle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Get the Chrome extension
            <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </a>
          <button
            role="menuitem"
            type="button"
            onClick={handleSignOut}
            className="flex h-[42px] w-full items-center gap-2.5 rounded-[9px] px-3 text-left text-sm font-medium text-destructive transition-colors hover:bg-[var(--hover)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}
