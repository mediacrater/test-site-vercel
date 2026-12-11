//components/how-it-works.tsx
//
// CHANGES (luxury tech redesign): "Four steps from upload to fixes." The three
// feature points and "See custom solutions" moved here from
// components/features.tsx. "Watch the demo on YouTube" moved up to the hero's
// platform strip (components/hero.tsx), same link.
"use client"

import Link from "next/link"
import { Clock3, Layers3, Lock } from "lucide-react"
import { useInView } from "@/hooks/use-in-view"

const steps = [
  { title: "Choose your creative", text: "Upload the video or image you are preparing to run, or paste a link to it." },
  { title: "Select the platforms", text: "Tell Mediacrater where the creative is going. Policy context matters." },
  { title: "Run the analysis", text: "The creative is checked for likely policy risks against the platforms you selected." },
  { title: "Review the findings", text: "Get risk levels, timestamps, policy context and suggested revisions." },
]

const extras = [
  {
    icon: Layers3,
    title: "Platform-specific analysis",
    text: "Each creative is checked against the policies of the platforms you choose, because the same ad can pass on one and fail on another.",
  },
  {
    icon: Clock3,
    title: "Timestamped findings",
    text: "Go straight to the moment that needs attention instead of rewatching the whole ad.",
  },
  {
    icon: Lock,
    title: "Privacy-first processing",
    text: "Your original file is used for the scan and then deleted from our storage. Ad creatives are valuable business data.",
  },
]

export function HowItWorks() {
  const { ref, inView } = useInView<HTMLOListElement>({ threshold: 0.4 })

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="py-16 sm:py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-verse="1 Corinthians 10:31">
          <h2 id="how-title" className="display-lg text-[clamp(2.1rem,4.4vw,3.4rem)]">
            Four steps from upload to fixes.
          </h2>
          <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-muted-foreground">
            A compliance review should not require a compliance department.
          </p>
        </div>

        <ol ref={ref} className="relative mt-16 grid gap-10 md:grid-cols-4 md:gap-8">
          {/* Track: horizontal on desktop, vertical on mobile. Fills once when it scrolls into view. */}
          <span
            aria-hidden="true"
            className="absolute bottom-2 left-[1.3rem] top-2 w-px bg-border md:bottom-auto md:left-0 md:right-0 md:top-[1.3rem] md:h-px md:w-auto"
          />
          <span
            aria-hidden="true"
            className={`absolute bottom-2 left-[1.3rem] top-2 w-px origin-top bg-[linear-gradient(90deg,#4c8dff,#9dbbff)] transition-transform duration-[1600ms] ease-[cubic-bezier(.22,1,.36,1)] md:bottom-auto md:left-0 md:right-0 md:top-[1.3rem] md:h-px md:w-auto md:origin-left ${
              inView ? "scale-x-100 scale-y-100" : "scale-y-0 md:scale-x-0 md:scale-y-100"
            }`}
          />
          {steps.map((step, i) => (
            <li key={step.title} className="relative pl-16 md:pl-0">
              <span
                className={`absolute left-0 top-0 flex h-[2.6rem] w-[2.6rem] items-center justify-center rounded-full border text-base font-semibold tabular-nums transition-[background,color,box-shadow,border-color] duration-500 md:static ${
                  inView ? "lux-cta border-transparent" : "border-[var(--input)] bg-background text-muted-foreground"
                }`}
                style={{ transitionDelay: inView ? `${200 + i * 320}ms` : "0ms" }}
              >
                {i + 1}
              </span>
              <h3 className="text-xl font-medium text-strong md:mt-7">{step.title}</h3>
              <p className="mt-2 max-w-[34ch] text-[1rem] leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>

        <ul className="mt-16 grid gap-6 md:grid-cols-3">
          {extras.map(({ icon: Icon, title, text }) => (
            <li key={title} className="lux-glass rounded-[20px] p-6">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--input)] bg-[radial-gradient(circle_at_50%_30%,var(--glow-1),var(--hover))]"
              >
                <Icon className="h-5 w-5 text-strong" />
              </span>
              <h3 className="mt-4 text-lg font-medium text-strong">{title}</h3>
              <p className="mt-2 max-w-[38ch] text-[1rem] leading-relaxed text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>

        <p className="mt-10 text-[1rem] text-muted-foreground">
          Running high volume or need an API?{" "}
          <Link href="/solutions" className="font-medium text-link underline underline-offset-4 hover:decoration-2">
            See custom solutions
          </Link>
        </p>
      </div>
    </section>
  )
}
