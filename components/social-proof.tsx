//components/social-proof.tsx
// Shows real direct messages from July 2025, before the product existed.
// Keep the caption honest: these are reactions to the idea, not product reviews.
const shots = [
  {
    src: "/images/testimonials/fb-comment-1.png",
    alt: "Message thread with Maham Khan, who replied to the idea with a thumbs up.",
  },
  {
    src: "/images/testimonials/fb-comment-2.png",
    alt: "Message from Roy Mark Olino Conde saying the idea is great and he had not seen software with this function.",
  },
  {
    src: "/images/testimonials/fb-comment-3.png",
    alt: "Message from S Tania Akther saying a tool that checks creatives before upload would save marketers time and stress.",
  },
]

export function SocialProof() {
  return (
    <section aria-labelledby="proof-title" className="overflow-hidden px-4 py-8 sm:px-6 sm:py-12 md:py-16 lg:px-8">
      <div className="lux-glass mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 rounded-[32px] px-6 py-10 sm:gap-14 sm:py-14 [background:radial-gradient(70%_90%_at_100%_0%,var(--glow-1),transparent_60%),var(--glass)] sm:px-10 lg:grid-cols-12 lg:gap-10 lg:px-14 lg:py-20">
        <div className="min-w-0 lg:col-span-5">
          <h2 id="proof-title" className="display-lg text-[clamp(2.1rem,4.4vw,3.4rem)]">
            The people buying the traffic know the problem.
          </h2>
          <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted-foreground">
            Policy issues are not theoretical when your campaigns are live. These conversations with media buyers are
            what led us to build a better way to review creatives before submission.
          </p>
          <p className="mt-6 text-[0.95rem] text-subtle">
            Direct messages from July 2025, when Mediacrater was still an idea.
          </p>
        </div>

        <div className="min-w-0 lg:col-span-7">
          <ul className="-mx-6 flex snap-x snap-mandatory scroll-px-6 gap-4 overflow-x-auto px-6 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 [scrollbar-width:none]">
            {shots.map((s, i) => (
              <li
                key={s.src}
                className={`w-[64vw] shrink-0 snap-center sm:w-auto ${i === 1 ? "sm:translate-y-8" : i === 2 ? "sm:translate-y-16" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.src}
                  alt={s.alt}
                  width={828}
                  height={1792}
                  loading="lazy"
                  decoding="async"
                  className="h-auto w-full rounded-[22px] border border-[var(--glass-border)] bg-black shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)]"
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
