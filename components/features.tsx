//components/features.tsx
//
// CHANGES (luxury tech redesign): this section now follows the approved home
// layout ("Full design v2" structure): the platform-vs-Mediacrater comparison,
// then the three reasons from the old insurance section and its CTA (same
// link and tracking parameters as components/ad-account-insurance.tsx, which
// is no longer on the page). The three feature points and "See custom
// solutions" moved to the steps section (components/how-it-works.tsx).
import Link from "next/link"
import { CircleAlert } from "lucide-react"

const INSURANCE_SIGNUP_URL = "/signup?src=home-insurance&utm_source=website&utm_medium=cta&utm_campaign=home-insurance"

const points = [
  {
    title: "Platforms rarely explain",
    body: "Meta, TikTok and YouTube reject ads and restrict accounts with little detail. You are left guessing what went wrong. Mediacrater flags likely issues before you upload.",
  },
  {
    title: "Whales get away with it",
    body: "Big brands survive violations that end small accounts. Mediacrater levels the field by teaching you the real rules faster.",
  },
  {
    title: "Your record follows you",
    body: "Rejections and restrictions stay on your account's record. Catching problems before upload means fewer of them. One bad upload can undo months of progress.",
  },
]

export function Features() {
  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="relative border-y border-border bg-[linear-gradient(180deg,var(--hover),transparent)] py-16 sm:py-24 md:py-32"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-verse="Colossians 3:23" className="max-w-3xl">
          <h2 id="features-title" className="display-lg text-[clamp(2.1rem,4.4vw,3.4rem)]">
            A rejection rarely says why. This shows you what to fix.
          </h2>
          <p className="mt-6 max-w-[60ch] text-lg leading-relaxed text-muted-foreground">
            Mediacrater examines the creative itself: visuals, on-screen text, spoken audio, claims and each
            platform&rsquo;s requirements. You get the reason and the fix, not just a verdict.
          </p>
        </div>

        <div className="mt-14 grid gap-6 lg:grid-cols-2 lg:gap-8">
          {/* What a platform usually says */}
          <div className="lux-glass flex flex-col rounded-[22px] p-7">
            <h3 className="text-[1rem] font-medium text-muted-foreground">What the platform tells you</h3>
            <div className="mt-5 max-w-sm rounded-xl border border-[var(--input)] bg-[var(--field)] p-5 text-muted-foreground">
              <div className="flex items-center gap-2.5">
                <CircleAlert className="h-5 w-5" aria-hidden="true" />
                <p className="font-medium text-strong">Ad rejected</p>
              </div>
              <p className="mt-2 text-[0.95rem] leading-relaxed">This ad doesn&rsquo;t follow our advertising policies.</p>
              <span className="mt-4 inline-flex h-9 items-center rounded-lg border border-[var(--input)] px-3.5 text-sm">
                Request review
              </span>
            </div>
            <p className="mt-auto pt-6 text-[0.95rem] font-medium text-muted-foreground">No timestamp. No quote. No fix.</p>
          </div>

          {/* What Mediacrater says: a dark product panel in both themes */}
          <div className="flex flex-col rounded-[22px] border border-ink-line bg-ink bg-[radial-gradient(90%_70%_at_0%_0%,rgba(255,107,94,0.18),transparent_60%)] p-7 text-ink-text shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_30px_70px_-40px_rgba(255,107,94,0.45)]">
            <h3 className="text-[1rem] font-medium text-white">What Mediacrater tells you</h3>
            <div className="mt-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="rounded-full bg-[rgba(255,123,110,0.16)] px-2.5 py-0.5 text-xs font-semibold text-[#ff8a7e]">High risk</span>
                <span className="timecode text-sm text-ink-muted">0:07</span>
                <span className="text-sm text-ink-muted">On-screen text</span>
              </div>
              <p className="mt-3 text-[1.35rem] font-medium tracking-[-0.02em] text-white">Unrealistic results claim</p>
              <p className="mt-3 border-l-2 border-[#ff7564] pl-3 text-[1.0625rem] font-medium">
                &ldquo;Clear skin in 3 days. Guaranteed.&rdquo;
              </p>
              <dl className="mt-5 grid gap-4 text-[0.975rem] leading-relaxed sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-ink-muted">Why it was flagged</dt>
                  <dd className="mt-1">Promises a specific outcome within a set time.</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-muted">Suggested fix</dt>
                  <dd className="mt-1">Remove the time frame and the guarantee. Describe what the product does.</dd>
                </div>
              </dl>
            </div>
            <p className="mt-auto pt-6 text-[0.95rem] text-ink-muted">The moment, the words that triggered it, and what to change.</p>
          </div>
        </div>

        <ul className="mt-16 grid gap-10 border-t border-border pt-12 md:grid-cols-3 md:gap-8">
          {points.map((p) => (
            <li key={p.title}>
              <h3 className="text-lg font-medium text-strong">{p.title}</h3>
              <p className="mt-2 max-w-[40ch] text-[1rem] leading-relaxed text-muted-foreground">{p.body}</p>
            </li>
          ))}
        </ul>

        <div className="mt-12 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link
            href={INSURANCE_SIGNUP_URL}
            className="lux-cta inline-flex h-12 items-center rounded-2xl px-6 text-[0.95rem] font-semibold"
          >
            Try Mediacrater free
          </Link>
          <span className="text-sm text-muted-foreground">No credit card required. 14-day free trial with 5 scans.</span>
        </div>
      </div>
    </section>
  )
}
