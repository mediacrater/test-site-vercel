//components/hero.tsx
"use client"

import { useEffect, useState } from "react"
import { MorphWord } from "@/components/home/morph-word"
import { ScanReel } from "@/components/home/scan-reel"
import { usePrefersReducedMotion } from "@/hooks/use-in-view"
import { ArrowUpRight } from "lucide-react"
import { SIGNIN_URL, SIGNUP_URL, YOUTUBE_DEMO_URL } from "@/lib/site-links"

const PLATFORMS = [
  { name: "Meta", icon: "/images/platform-icons/meta.png" },
  { name: "TikTok", icon: "/images/platform-icons/tiktok.png" },
  { name: "YouTube", icon: "/images/platform-icons/youtube.png" },
  { name: "Pinterest", icon: "/images/platform-icons/pinterest.png" },
  { name: "X", icon: "/images/platform-icons/x.png" },
]

export function Hero() {
  // The headline asks a question until the example scan finishes, then answers it.
  const [known, setKnown] = useState(false)
  const reduced = usePrefersReducedMotion()

  // Safety net in case the scan animation never reports back.
  useEffect(() => {
    const t = window.setTimeout(() => setKnown(true), 5500)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <section
      data-verse="John 14:6 - Jesus answered: I am the way and the truth and the life. No one comes to the Father except through me."
      className="relative pb-20 pt-[calc(var(--header-h)+3rem)] md:pb-28 md:pt-[calc(var(--header-h)+4.5rem)]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h1 className="display-xl text-[clamp(2.75rem,11.2vw,4rem)] sm:text-[clamp(3rem,7.6vw,6.5rem)]">
          <span className="sr-only">Know before you launch.</span>
          <span aria-hidden="true">
            <MorphWord from="Question" to="Know" changed={known} reduced={reduced} />
            <br className="sm:hidden" />
            <span className="hidden sm:inline"> </span>
            before
            <br className="hidden sm:inline" />
            <span className="sm:hidden"> </span>
            <span className="hidden sm:inline"> </span>
            you
            <br className="sm:hidden" />
            <span className="hidden sm:inline"> </span>
            launch
            <MorphWord from="..?" to="." changed={known} reduced={reduced} />
          </span>
        </h1>

        <div className="mt-8 grid gap-8 md:mt-10 lg:grid-cols-12 lg:items-end lg:gap-10">
          <p className="max-w-[40ch] text-lg leading-relaxed text-muted-foreground sm:text-xl lg:col-span-7">
            Mediacrater scans your video and image ads for likely policy issues, with timestamps and suggested fixes,
            before you spend money promoting them.
          </p>

          <div className="flex flex-col gap-3 lg:col-span-5 lg:items-end">
            <div className="flex flex-wrap gap-3">
              <a
                href={SIGNUP_URL}
                className="lux-cta inline-flex h-14 items-center rounded-2xl px-8 text-base font-semibold active:scale-[0.98]"
              >
                Try it free
              </a>
              <a
                href={SIGNIN_URL}
                className="lux-ghost inline-flex h-14 items-center rounded-2xl px-6 text-base font-medium"
              >
                Log in
              </a>
            </div>
            <p className="text-sm text-muted-foreground">14-day free trial with 5 scans. No credit card required.</p>
          </div>
        </div>

        <div className="mt-12 md:mt-16">
          <ScanReel onComplete={() => setKnown(true)} />
        </div>

        <div className="lux-glass mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-[18px] px-6 py-4">
          <p className="text-[0.95rem] text-muted-foreground">Checks creatives against the ad policies of</p>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {PLATFORMS.map((p) => (
              <li key={p.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.icon} alt={p.name} title={p.name} width={30} height={30} className="h-[30px] w-[30px] object-contain" loading="lazy" />
              </li>
            ))}
          </ul>
          <a
            href={YOUTUBE_DEMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[0.95rem] font-medium text-link hover:underline"
          >
            Watch the demo on YouTube
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
      </div>
    </section>
  )
}
