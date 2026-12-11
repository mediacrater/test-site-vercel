//components/cta.tsx
import { SIGNUP_URL } from "@/lib/site-links"

export function CTA() {
  return (
    <section aria-labelledby="cta-title" className="px-4 py-16 sm:px-6 md:py-24 lg:px-8">
      <div className="lux-glass relative mx-auto max-w-7xl overflow-hidden rounded-[36px] px-7 py-16 [background:radial-gradient(60%_120%_at_85%_110%,var(--glow-1),transparent_65%),radial-gradient(50%_80%_at_0%_0%,var(--glow-2),transparent_60%),var(--glass)] sm:px-12 md:py-24 lg:px-16">
        <h2 id="cta-title" className="display-xl max-w-[14ch] text-[clamp(2.6rem,7.2vw,6rem)]">
          Stop guessing. Start knowing.
        </h2>
        <div className="mt-10 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <p className="max-w-[44ch] text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Put your creative through a policy-focused review before you put budget behind it.
          </p>
          <div className="flex flex-col gap-3 md:items-end">
            <a
              href={SIGNUP_URL}
              className="lux-cta inline-flex h-14 items-center rounded-2xl px-8 text-base font-semibold active:scale-[0.98]"
            >
              Try Mediacrater free
            </a>
            <p className="text-sm text-muted-foreground">14-day free trial. No credit card required.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
