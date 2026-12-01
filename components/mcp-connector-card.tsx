// components/mcp-connector-card.tsx
// Settings card for the Claude connector: on/off switch, monthly scan limit,
// usage this month, and the connector URL to paste into Claude.
//
// Mount it on the Settings page, passing the browser Supabase client the page
// already uses. Writes go to mcp_settings under RLS (own row only, first-party
// sessions only), so Claude itself can never change this limit.
"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 1000;

type Props = {
  supabase: SupabaseClient;
  userId: string;
  isPaid: boolean;
  connectorUrl: string; // e.g. https://mcp.mediacrater.com/mcp
  upgradeHref?: string;
};

function currentPeriodStart() {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${month}-01`;
}

function nextResetLabel() {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" });
}

export function McpConnectorCard({ supabase, userId, isPaid, connectorUrl, upgradeHref = "/buy-scans" }: Props) {
  const [enabled, setEnabled] = useState(true);
  const [limit, setLimit] = useState(String(DEFAULT_LIMIT));
  const [used, setUsed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isPaid) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    (async () => {
      const [settingsRes, usageRes] = await Promise.all([
        supabase.from("mcp_settings").select("enabled, monthly_scan_limit").eq("user_id", userId).maybeSingle(),
        supabase.from("mcp_usage").select("scans_used").eq("user_id", userId).eq("period_start", currentPeriodStart()).maybeSingle(),
      ]);
      if (cancelled) return;

      if (settingsRes.error || usageRes.error) {
        setStatus("Could not load connector settings. Refresh to try again.");
      } else {
        if (settingsRes.data) {
          setEnabled(settingsRes.data.enabled);
          setLimit(String(settingsRes.data.monthly_scan_limit));
        }
        setUsed(usageRes.data?.scans_used ?? 0);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, userId, isPaid]);

  async function save() {
    const value = Number(limit);
    if (!Number.isInteger(value) || value < 0 || value > MAX_LIMIT) {
      setStatus(`Enter a whole number from 0 to ${MAX_LIMIT}.`);
      return;
    }
    setSaving(true);
    setStatus(null);
    const { error } = await supabase
      .from("mcp_settings")
      .upsert({ user_id: userId, enabled, monthly_scan_limit: value }, { onConflict: "user_id" });
    setSaving(false);
    setStatus(error ? "Could not save. Try again." : "Saved.");
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(connectorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatus("Copy failed. Select the address and copy it manually.");
    }
  }

  const limitNumber = Number(limit);
  const remaining = Number.isInteger(limitNumber) ? Math.max(0, limitNumber - used) : 0;

  return (
    <section className="rounded-lg border bg-card p-6">
      <h2 className="text-lg font-semibold">Claude connector</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Scan ads from inside Claude. Connector scans come out of your plan&apos;s scans, and Claude can never go past the monthly limit you set here.
      </p>

      {!isPaid ? (
        <p className="mt-4 text-sm">
          The Claude connector is available on paid plans.{" "}
          <a href={upgradeHref} className="font-medium underline underline-offset-4">See plans</a>
        </p>
      ) : loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="mt-5">
            <label className="text-sm font-medium" htmlFor="mcp-url">Connector address</label>
            <div className="mt-1 flex gap-2">
              <input
                id="mcp-url"
                readOnly
                value={connectorUrl}
                className="w-full rounded-md border bg-background px-3 py-2 font-mono text-sm"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button type="button" onClick={copyUrl} className="shrink-0 rounded-md border px-3 py-2 text-sm font-medium">
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              In Claude: Settings, Connectors, Add custom connector, then paste this address.
            </p>
          </div>

          <label className="mt-5 flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4"
            />
            Allow Claude to run scans
          </label>

          <div className="mt-4">
            <label className="text-sm font-medium" htmlFor="mcp-limit">Monthly scan limit for Claude</label>
            <input
              id="mcp-limit"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_LIMIT}
              step={1}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              className="mt-1 w-32 rounded-md border bg-background px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Used this month: {used}. Remaining for Claude: {remaining}. Resets on {nextResetLabel()} (UTC).
            </p>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </>
      )}

      {status ? <p className="mt-3 text-sm text-muted-foreground" role="status">{status}</p> : null}
    </section>
  );
}
