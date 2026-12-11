//components/pricing.tsx
//
// CHANGES (onboarding): the paid plans' names, prices and scan amounts are
// read from lib/mediacrater/plans.ts (the same file the buy page and the
// onboarding plan screen use), so a price can no longer differ between pages.
// The table shows exactly what it showed before.
//
// CHANGES (luxury tech redesign): plans show as cards first, with each plan's
// button (same links as before). The full comparison table is one click away
// behind "Compare all features"; its rows are unchanged.
"use client"

import { useState } from "react"
import { Check, Minus } from "lucide-react"
import { PRICING_SIGNUP_URL } from "@/lib/site-links"
import { PLANS, type PlanId } from "@/lib/mediacrater/plans"

// Wording for this table only.
const PLAN_BLURBS: Record<PlanId, string> = {
  startup: "For solo dropshippers testing creatives",
  established: "For brands running consistent paid campaigns",
  scaler: "For media buyers scaling across multiple offers",
  agency: "For agencies managing multiple client accounts",
}

const plans = [
  { name: "Free trial", price: "$0", period: "for 14 days", description: "5 scans to try it. No credit card required", cta: "Start free trial", popular: false },
  ...PLANS.map((plan) => ({
    name: plan.name,
    price: `$${plan.price}`,
    period: "/mo",
    description: PLAN_BLURBS[plan.id],
    cta: `Get ${plan.name}`,
    popular: false,
  })),
]

type CellValue = boolean | string

const scanFeatureRows: { label: string; sub?: string; values: CellValue[] }[] = [
  { label: "Video & image scanning", values: [true, true, true, true, true] },
  { label: "All platforms supported", values: [true, true, true, true, true] },
  { label: "Violation timestamps & fixes", values: [true, true, true, true, true] },
  { label: "Scan type", values: ["Regular", "Regular + Deep", "Regular + Deep", "Regular + Deep", "Regular + Deep"] },
  { label: "Scans", sub: "Trial: 5 in total. Plans: per month", values: ["5", ...PLANS.map((plan) => String(plan.scans))] },
  { label: "Campaigns / month", values: ["1", "3–6", "20–33", "50–83", "200–300+"] },
  { label: "Priority processing", values: [false, true, true, true, true] },
  { label: "Scan history", values: [false, true, true, true, true] },
  { label: "Audio analysis", values: [false, true, true, true, true] },
]

const extensionFeatureRows: { label: string; sub?: string; values: CellValue[] }[] = [
  { label: "Unlimited individual downloads", values: [true, true, true, true, true] },
  { label: "Batch ZIP downloads", values: [true, true, true, true, true] },
  { label: "Local creative library storage", values: [true, true, true, true, true] },
]

function Cell({ value }: { value: CellValue }) {
  if (typeof value === "boolean") {
    return value ? (
      <>
        <Check className="mx-auto h-[1.15rem] w-[1.15rem] text-sev-low" strokeWidth={2.5} aria-hidden="true" />
        <span className="sr-only">Included</span>
      </>
    ) : (
      <>
        <Minus className="mx-auto h-4 w-4 text-muted-foreground/50" aria-hidden="true" />
        <span className="sr-only">Not included</span>
      </>
    )
  }
  return <span className="text-[0.95rem] font-medium text-foreground">{value}</span>
}

function Rows({ rows }: { rows: { label: string; sub?: string; values: CellValue[] }[] }) {
  return (
    <>
      {rows.map((row) => (
        <tr key={row.label} className="border-t border-border">
          <th scope="row" className="sticky left-0 z-10 bg-popover px-5 py-4 text-left text-[0.975rem] font-medium text-foreground">
            {row.label}
            {row.sub && <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{row.sub}</span>}
          </th>
          {plans.map((plan, i) => (
            <td key={plan.name} className={`px-4 py-4 text-center ${plan.popular ? "bg-primary/[0.06]" : ""}`}>
              <Cell value={row.values[i]} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

export function Pricing() {
  const [showTable, setShowTable] = useState(false)

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="py-16 sm:py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-verse="Matthew 6:33" className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h2 id="pricing-title" className="display-lg text-[clamp(2.1rem,4.4vw,3.4rem)]">
              Simple, transparent pricing
            </h2>
            <p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-muted-foreground">
              Pick a plan based on how many campaigns you run per month. Pay yearly and get 2 months free. Cancel anytime.
            </p>
          </div>
          <p className="text-[0.95rem] text-muted-foreground">Prices are listed in USD.</p>
        </div>

        <ul className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {plans.map((plan, i) => {
            const highlighted = i === 0
            return (
              <li
                key={plan.name}
                className={`flex flex-col rounded-[22px] p-5 backdrop-blur-xl ${
                  highlighted
                    ? "lux-selected border-2"
                    : "border border-[var(--glass-border)] bg-[image:var(--glass)] shadow-[var(--glass-shadow)]"
                }`}
              >
                <h3 className="text-[1.0625rem] font-medium text-strong">{plan.name}</h3>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="lux-silver text-[2.4rem] font-medium leading-none tracking-[-0.04em] tabular-nums">{plan.price}</span>
                  <span className="text-sm text-subtle">{plan.period}</span>
                </p>
                <p className="mt-3 flex-1 text-sm leading-snug text-muted-foreground">{plan.description}</p>
                <a
                  href={PRICING_SIGNUP_URL}
                  className={`mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl text-sm ${
                    highlighted ? "lux-cta font-semibold" : "lux-ghost font-medium"
                  }`}
                >
                  {plan.cta}
                </a>
              </li>
            )
          })}
        </ul>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <ul className="flex flex-wrap gap-x-8 gap-y-2 text-[0.95rem] text-muted-foreground">
            <li>Secure checkout with Stripe</li>
            <li>Cancel anytime</li>
            <li>No hidden fees</li>
          </ul>
          <button
            type="button"
            onClick={() => setShowTable((value) => !value)}
            aria-expanded={showTable}
            aria-controls="pricing-compare"
            className="lux-ghost h-11 rounded-xl px-5 text-sm font-medium"
          >
            {showTable ? "Hide the comparison" : "Compare all features"}
          </button>
        </div>

        <div id="pricing-compare" hidden={!showTable} className="lux-glass mt-6 overflow-hidden rounded-[22px]">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse">
              <caption className="sr-only">Mediacrater plans and what each includes</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 w-[220px] bg-popover px-5 py-4 text-left">
                    <span className="text-[0.95rem] font-medium text-muted-foreground">Compare plans</span>
                  </th>
                  {plans.map((plan) => (
                    <th key={plan.name} scope="col" className="px-4 py-4 text-center text-[0.95rem] font-medium text-strong">
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Rows rows={scanFeatureRows} />
                <tr className="border-t border-border bg-[var(--sel)]">
                  <th colSpan={plans.length + 1} scope="colgroup" className="px-5 py-4 text-left">
                    <span className="block text-[1rem] font-medium text-strong">Chrome extension</span>
                    <span className="mt-0.5 block text-sm font-normal text-muted-foreground">
                      Included with the free Chrome extension on every plan.
                    </span>
                  </th>
                </tr>
                <Rows rows={extensionFeatureRows} />
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}
