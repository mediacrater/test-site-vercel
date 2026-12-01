// app/oauth/consent/page.tsx
// Consent screen for Supabase Auth's OAuth 2.1 server. Claude (or any MCP client)
// sends the user here with ?authorization_id=... after they add the connector.
// Set Authentication > OAuth Server > Authorization Path to /oauth/consent.
"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
// The shared browser client the rest of the web app uses.
import { supabase } from "@/lib/mediacrater/supabaseClient";

// app/signin/page.tsx sends the user back to the "redirect" value after signing in.
const SIGN_IN_PATH = "/signin";

// Shape returned by supabase.auth.oauth.getAuthorizationDetails (auth-js 2.78+).
type AuthDetails = {
  authorization_id: string;
  redirect_uri?: string;
  scope?: string;
  client?: { client_id?: string; client_name?: string; client_uri?: string; name?: string };
};

function hostOf(url?: string) {
  if (!url) return "unknown";
  try {
    return new URL(url).host;
  } catch {
    return "unknown";
  }
}

function ConsentInner() {
  const router = useRouter();
  const params = useSearchParams();
  const authorizationId = params.get("authorization_id") || "";

  const [details, setDetails] = useState<AuthDetails | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!authorizationId || authorizationId.length > 200) {
        setError("This connection link is invalid. Start again from Claude.");
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        const back = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
        router.replace(`${SIGN_IN_PATH}?redirect=${encodeURIComponent(back)}`);
        return;
      }
      if (cancelled) return;
      setEmail(userData.user.email ?? null);

      const { data, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (cancelled) return;
      if (detailsError || !data) {
        setError("This connection request expired or is invalid. Start again from Claude.");
        return;
      }

      // Already approved before: newer Supabase versions hand back the redirect straight away.
      if ("redirect_url" in data && typeof (data as { redirect_url?: unknown }).redirect_url === "string") {
        window.location.assign((data as { redirect_url: string }).redirect_url);
        return;
      }

      setDetails(data as unknown as AuthDetails);
    })();

    return () => {
      cancelled = true;
    };
  }, [authorizationId, router]);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const { data, error: decisionError } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId)
      : await supabase.auth.oauth.denyAuthorization(authorizationId);

    if (decisionError || !data?.redirect_url) {
      setBusy(false);
      setError("Something went wrong. Start again from Claude.");
      return;
    }
    window.location.assign(data.redirect_url);
  }

  if (error) {
    return (
      <Shell>
        <h1 className="text-xl font-semibold">Connection not possible</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error}</p>
      </Shell>
    );
  }

  if (!details) {
    return (
      <Shell>
        <p className="text-sm text-muted-foreground">Checking the connection request…</p>
      </Shell>
    );
  }

  const appName = details.client?.client_name || details.client?.name || "An application";
  const returnHost = details.redirect_uri ? hostOf(details.redirect_uri) : hostOf(details.client?.client_uri);

  return (
    <Shell>
      <h1 className="text-xl font-semibold">Connect {appName} to Mediacrater</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Signed in as <span className="font-medium text-foreground">{email}</span>
      </p>

      <div className="mt-6 rounded-lg border p-4 text-sm">
        <p className="font-medium">If you approve, this app can:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Scan ad creatives with your plan&apos;s scans, up to the monthly connector limit you set in Settings</li>
          <li>Read the results of scans it started and your remaining scans</li>
        </ul>
        <p className="mt-3 text-muted-foreground">
          It cannot change your plan, billing, settings or connector limit.
        </p>
      </div>

      <p className="mt-4 text-sm">
        After approving you will be sent to <span className="font-mono font-medium">{returnHost}</span>.
        Only approve if you started this from Claude yourself and that address is{" "}
        <span className="font-mono">claude.ai</span> or an app you trust.
      </p>

      <div className="mt-6 flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => decide(true)}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          Approve
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => decide(false)}
          className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Deny
        </button>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col justify-center px-6 py-12">
      {children}
    </main>
  );
}

export default function OAuthConsentPage() {
  return (
    <Suspense fallback={<Shell><p className="text-sm text-muted-foreground">Loading…</p></Shell>}>
      <ConsentInner />
    </Suspense>
  );
}
