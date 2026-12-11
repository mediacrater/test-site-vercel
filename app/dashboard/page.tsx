// app/dashboard/page.tsx
//
// CHANGES (browser warning): <BrowserSupportWarning /> mounts once the
// dashboard has loaded, so it doesn't pop up over the loading state.
//
// CHANGES (onboarding):
//   - the gate. After the profile loads, an account that has never seen the
//     onboarding questions (or started them and neither finished nor skipped)
//     is sent to /onboarding. It is the only place that redirect happens, so
//     every way of arriving here (sign-in, sign-up, Google, email
//     verification) is covered. It never fires for a visit that came to scan a
//     link (?scan_url), came back from checkout (?checkout) or asked for the
//     tour (?tour), for a locked account, or when the onboarding row cannot be
//     read. Off entirely unless NEXT_PUBLIC_ONBOARDING=on.
//   - <TutorialDialog /> mounts with the loaded dashboard ("Watch the
//     tutorial" popup and the interactive tour).
//   - data-tour="scan-box" marks the scan block for the tour. It changes
//     nothing visually.
//
// CHANGES (luxury tech redesign): no page header; the scan workspace's own
// step titles lead the page ("What are you scanning?"). The checkout banner
// is a small glass pill, and the Scan History card is a slim glass row.
// The signed-in email now sits in the sidebar's account button.

'use client';

import {
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  useRouter,
  useSearchParams,
} from 'next/navigation';

import Link from 'next/link';

import {
  AppShell,
} from '@/components/app-shell';

import {
  ScanWorkspace,
  type CompletedScanFeedbackTarget,
  type WorkspaceProfile,
} from '@/components/scan-workspace';

import {
  ScanFeedback,
} from '@/components/scan-feedback';

import {
  BrowserSupportWarning,
} from '@/components/browser-support-warning';

import {
  supabase,
} from '@/lib/mediacrater/supabaseClient';

import { trackPurchaseConversion } from '@/lib/ads-conversion';

import {
  TutorialDialog,
} from '@/components/onboarding/tutorial-dialog';

import {
  ONBOARDING_ENABLED,
  isOnboardingUnavailable,
} from '@/lib/onboarding/config';

import {
  refreshOnboardingRow,
  shouldAutoOpenOnboarding,
} from '@/lib/onboarding/useOnboardingRow';

interface UserProfile
  extends WorkspaceProfile {
  id: string;
  scans_made: number;
  account_status: string;
  scan_history: boolean;
  subscription_cancel_at?:
    | string
    | null;
  subscription_renews_at?:
    | string
    | null;
}


export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <AppShell userEmail={null}>
          <p className="text-muted-foreground text-sm">
            Loading...
          </p>
        </AppShell>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

function DashboardContent() {
  const router =
    useRouter();

  const searchParams =
    useSearchParams();

  const getSigninRedirectUrl = () => {
    const scanUrl =
      searchParams.get('scan_url');

    return scanUrl
      ? '/signin?reason=scan_login_required'
      : '/signin';
  };
  
  const [
    showCheckoutSuccess,
    setShowCheckoutSuccess,
  ] =
    useState(false);

  const [
    user,
    setUser,
  ] =
    useState<any>(null);

  const [
    profile,
    setProfile,
  ] =
    useState<UserProfile | null>(
      null
    );

  const [
    loading,
    setLoading,
  ] =
    useState(true);

  const [
    feedbackTarget,
    setFeedbackTarget,
  ] =
    useState<CompletedScanFeedbackTarget | null>(
      null
    );

  // Onboarding gate. Read once, on the first render: the scanner and the
  // checkout banner both remove their parameter from the address afterwards,
  // and the visit must still count as "came here for something else".
  const arrivedWithPurpose =
    useRef(
      Boolean(
        searchParams.get('scan_url') ||
        searchParams.get('checkout') ||
        searchParams.get('tour')
      )
    ).current;

  // The gate is worked out once per visit. The effect below can run more than
  // once (the address changes, React re-runs effects in development); every
  // run gets this same answer instead of asking again.
  const onboardingGate =
    useRef<Promise<boolean> | null>(null);

  const shouldSendToOnboarding =
    (
      profileData: UserProfile | null
    ): Promise<boolean> => {
      if (!ONBOARDING_ENABLED) return Promise.resolve(false);

      if (!onboardingGate.current) {
        onboardingGate.current = (async () => {
          if (arrivedWithPurpose) return false;
          if (isOnboardingUnavailable()) return false;
          // A locked account has something more urgent to deal with first.
          if (profileData?.account_status === 'action_required') return false;

          // Never throws. If the row cannot be read (network, migration not
          // run), the answer is "no" and the dashboard opens as usual.
          const onboarding = await refreshOnboardingRow();
          return shouldAutoOpenOnboarding(onboarding);
        })();
      }

      return onboardingGate.current;
    };

  useEffect(() => {
    if (
      searchParams.get(
        'checkout'
      ) === 'success'
    ) {
      setShowCheckoutSuccess(
        true
      );

      window.history.replaceState(
        {},
        '',
        '/dashboard'
      );
    }
  }, [searchParams]);

  useEffect(() => {
    const initAuth =
      async () => {
        const {
          data: {
            session,
          },
        } =
          await supabase.auth.getSession();

        if (!session) {
          router.replace(getSigninRedirectUrl());
          return;
        }

        setUser(
          session.user
        );

        const profileData =
          await fetchUserData(
            session.user.id
          );

        // Onboarding gate: keep showing "Loading your dashboard..." while the
        // browser moves to /onboarding, instead of flashing the dashboard.
        if (await shouldSendToOnboarding(profileData)) {
          router.replace('/onboarding');
          return;
        }

        setLoading(false);
      };

    initAuth();

    const {
      data: {
        subscription,
      },
    } =
      supabase.auth.onAuthStateChange(
        async (
          event,
          session
        ) => {
          if (
            event ===
              'SIGNED_OUT' ||
            !session
          ) {
            setUser(null);

            router.replace(
              getSigninRedirectUrl()
            );
          } else {
            setUser(
              session.user
            );
          }
        }
      );

    return () =>
      subscription.unsubscribe();
  }, [router, searchParams]);

  const fetchUserData =
    async (
      userId: string
    ): Promise<UserProfile | null> => {
      try {
        const {
          data:
            profileData,

          error:
            profileErr,
        } =
          await supabase
            .from(
              'profiles'
            )
            .select('*')
            .eq(
              'id',
              userId
            )
            .single();

        if (
          !profileErr &&
          profileData
        ) {
          setProfile(
            profileData
          );

          return profileData as UserProfile;
        }
      } catch (err) {
        console.error(
          'Error fetching dashboard data:',
          err
        );
      }

      return null;
    };

  const conversionSent = useRef(false);

  // Stripe's webhook can land a moment after the redirect, so the profile may
  // still say "free". Re-check up to 5 times, 2 seconds apart.
  useEffect(() => {
    if (!showCheckoutSuccess || !user) return;
    if (profile?.plan && profile.plan !== 'free') return;

    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      fetchUserData(user.id);
      if (tries >= 5) clearInterval(timer);
    }, 2000);

    return () => clearInterval(timer);
  }, [showCheckoutSuccess, user, profile?.plan]);

  // Google Ads purchase conversion: once, and only after the profile confirms a paid plan.
  useEffect(() => {
    if (!showCheckoutSuccess || conversionSent.current) return;
    if (!profile?.plan || profile.plan === 'free') return;
    if (trackPurchaseConversion(profile.plan)) conversionSent.current = true;
  }, [showCheckoutSuccess, profile]);  

  if (loading) {
    return (
      <AppShell
        userEmail={null}
      >
        <p className="text-muted-foreground text-sm">
          Loading your dashboard...
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell
      userEmail={
        user?.email ??
        null
      }
      plan={
        profile?.plan ??
        null
      }
      scansRemaining={
        profile
          ?.scans_remaining ??
        null
      }
      scansPerMonth={
        profile
          ?.scans_per_month ??
        null
      }
    >
      <BrowserSupportWarning />
      <TutorialDialog />

      <h1 className="sr-only">Dashboard</h1>

      {showCheckoutSuccess && (
        <div
          role="status"
          className="lux-glass mb-8 flex w-fit max-w-full items-center gap-2 rounded-full py-0.5 pl-4 pr-0.5 text-sm"
        >
          <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-sev-low shadow-[0_0_10px_var(--sev-low)]" />
          <p className="text-foreground">
            <span className="font-semibold text-strong">
              You're all set!
            </span>

            {profile?.plan &&
            profile.plan !==
              'free'
              ? ` You're now on the ${profile.plan
                  .charAt(0)
                  .toUpperCase()}${profile.plan.slice(
                  1
                )} plan.`
              : ' Your plan has been updated.'}
          </p>

          <button
            onClick={() =>
              setShowCheckoutSuccess(
                false
              )
            }
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--hover)] hover:text-strong"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      <div
        className="mb-10"
        data-tour="scan-box"
      >
        <ScanWorkspace
          profile={
            profile
          }
          onScanComplete={() =>
            user &&
            fetchUserData(
              user.id
            )
          }
          onResultsChange={
            setFeedbackTarget
          }
        />
      </div>

      {feedbackTarget ? (
        <ScanFeedback
          key={
            feedbackTarget.items
              .map(
                (item) =>
                  item.creativeId
              )
              .join(':')
          }
          items={
            feedbackTarget.items
          }
          isBatch={
            feedbackTarget.isBatch
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-[13px] text-subtle">
            <span className="font-medium text-foreground">
              Scan History.
            </span>{' '}
            {profile
              ?.scan_history
              ? 'Every scan you run is saved automatically.'
              : 'Available on paid plans. Automatically saves every scan you run.'}
          </p>

          <Link
            href="/scan-history"
            className="lux-ghost shrink-0 rounded-xl px-4 py-2 text-sm font-medium"
          >
            {profile
              ?.scan_history
              ? 'View History'
              : 'Learn more'}
          </Link>
        </div>
      )}
    </AppShell>
  );
}
