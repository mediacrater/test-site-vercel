//components/faq.tsx
// CHANGES (luxury tech redesign): the first 6 questions show, with "Show all"
// for the rest. All of them stay in the page's FAQ structured data.
"use client"

import { useState } from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { JsonLd } from "@/components/tools/json-ld"
import { CONTACT_EMAIL } from "@/lib/legal/policies"

const faqs: [string, string][] = [
  ["Why don't you offer a free plan anymore?", "Every scan costs us real money to run, and a permanent free plan wasn't sustainable, especially with people creating multiple accounts to get extra scans, bypassing our automated abuse checks and violating our Terms of Service. For our service to make sense, we replaced it with a free trial: 14 days and 5 scans, no credit card required. That's enough to scan your own ads and see whether Mediacrater catches problems before you upload. After the trial, paid plans start at $10 a month or $100 a year."],
  ["What is ad creative compliance?", "Ad creative compliance is the process of reviewing an advertisement for potential violations of an advertising platform's policies before the ad is submitted or launched."],
  ["How does the free trial work?", "Every new account gets a 14-day free trial with 5 scans, and no credit card is needed. The trial ends when the 14 days pass or when you use the 5 scans, whichever comes first. After that you need a paid plan to keep scanning. We never charge you automatically, because we don't ask for a card up front."],
  ["Why can't I start a second free trial with another account?", "The free trial is one per person. Extra accounts are allowed, but accounts that appear to be linked by the same device or network share one set of 5 free scans. Paid accounts are not limited this way. You can get more scans by subscribing to a plan. If you think your accounts were linked by mistake, for example because you share a device or network with someone else, contact us and we'll review it."],
  ["How do yearly plans work?", "A yearly plan costs 10 times the monthly price, so you get 2 months free, and is billed once a year. You get the plan's monthly scans on the day you subscribe and the same amount on the same day of each following month. Unused scans carry over until your year ends. If you cancel, the plan and the monthly scans continue until the end of the year you paid for, but the remaining months are not refunded."], 
  ["What does Mediacrater analyze?", "Mediacrater analyzes your creative for potential policy risks, including relevant visual content, language, claims, and other signals depending on the scan type and platform selected."],
  ["Which advertising platforms are supported?", "Mediacrater supports analysis for major advertising platforms including Meta, TikTok, YouTube, Pinterest and X. Available platform coverage can evolve as policies and the product develop."],
  ["Can Mediacrater guarantee that my ad will be approved?", "No. Mediacrater identifies potential policy risks. It does not control a platform's final review or approval decision."],
  ["Does Mediacrater analyze video ads?", "Yes. Video analysis can identify potential issues at specific points in the creative, making it easier to review the exact language or visual that triggered a finding."],
  ["Is my video data secure?", "Your original file is sent to us only to run the scan and is deleted from our storage when the scan finishes. We keep the text results with your account, and on paid plans a low resolution thumbnail for Scan History. How our AI provider handles the content it analyzes is explained in our Privacy Policy."],
  ["Why do you retain thumbnails?", "We retain deliberately low resolution thumbnails of your image and video creatives as a visual reference for the Scan History feature. These thumbnails are collected and stored for scans made by clients on any paid plan."],
  ["Do unused scans expire?", "On monthly plans, scans reset to the full amount of your plan when your billing period renews, and unused scans do not carry over. On yearly plans, your scans are added every month and unused scans carry over until your year ends. When the plan renews for a new year, the cycle starts again."],
  ["Is Mediacrater affiliated with Meta, TikTok, or Google?", "No. Mediacrater is an independent tool and is not affiliated with, endorsed by, or sponsored by any of the platforms we analyze, including Meta. Platform logos are displayed solely for user experience to indicate which policies are being checked."],
]

const FIRST_VISIBLE = 6

export function FAQ() {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? faqs : faqs.slice(0, FIRST_VISIBLE)

  return (
    <section id="faq" aria-labelledby="faq-title" className="border-t border-border py-16 sm:py-24 md:py-32">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map(([q, a]) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        }}
      />
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-[calc(var(--header-h)+3rem)]">
            <h2 id="faq-title" className="display-lg text-[clamp(2.1rem,4.4vw,3.4rem)]">
              Questions before you launch?
            </h2>
            <p className="mt-5 max-w-[36ch] text-lg leading-relaxed text-muted-foreground">
              The answers media buyers usually want first. Anything else, email{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-link underline underline-offset-4 [overflow-wrap:anywhere]">
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
        </div>

        <div className="w-full lg:col-span-7 lg:col-start-6">
          <Accordion type="single" collapsible className="w-full">
            {visible.map(([q, a], i) => (
              <AccordionItem key={q} value={`item-${i}`} className="border-[var(--input)] first:border-t">
                <AccordionTrigger className="py-6 text-left text-[1.125rem] font-medium leading-snug text-strong hover:no-underline [&>svg]:size-5 [&>svg]:text-link">
                  {q}
                </AccordionTrigger>
                <AccordionContent className="max-w-[62ch] pb-7 text-[1.0625rem] leading-relaxed text-muted-foreground">
                  {a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          {faqs.length > FIRST_VISIBLE && (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              aria-expanded={showAll}
              className="lux-ghost mt-6 h-11 rounded-xl px-5 text-sm font-medium"
            >
              {showAll ? "Show fewer questions" : `Show all ${faqs.length} questions`}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
