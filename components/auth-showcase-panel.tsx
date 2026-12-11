'use client';

// components/auth-showcase-panel.tsx
//
// The non-form side of the split-screen sign-in/sign-up layout. Fixed dark
// ink background regardless of site theme, while the form side follows it.
//
// The quotes are real replies to Edward's direct messages from July 2025,
// when the product was still an idea. Quote only what each person wrote,
// and keep the "feedback on the idea" label so they don't read as reviews.

const TESTIMONIALS = [
  {
    name: 'Roy Mark Olino Conde',
    role: 'Media Buyer',
    quote: "The idea is great and I didn't see any software yet with this function.",
  },
  {
    name: 'S Tania Akther',
    role: 'Ad Specialist',
    quote: 'A tool that checks creatives before uploading would save time and stress for marketers.',
  },
];

export function AuthShowcasePanel({ variant }: { variant: 'signin' | 'signup' }) {
  const heading =
    variant === 'signup' ? 'Stop guessing whether your ad will get banned.' : 'Welcome back.';

  const subheading =
    variant === 'signup'
      ? 'Scan your creative against Meta, TikTok, YouTube, Pinterest, and X policies before you spend a dollar on media.'
      : 'Your scans, history, and plan are exactly where you left them.';

  const quotes = variant === 'signup' ? TESTIMONIALS : TESTIMONIALS.slice(0, 1);

  return (
    <div className="relative hidden min-h-screen w-1/2 flex-col justify-between overflow-hidden border-r border-ink-line bg-[#000] bg-[radial-gradient(70%_50%_at_100%_0%,rgba(76,141,255,0.28),transparent_65%),radial-gradient(60%_45%_at_0%_100%,rgba(200,210,230,0.1),transparent_60%)] px-12 py-14 text-[#e9ebee] lg:flex">
      <div>
        <a href="/" className="inline-flex items-center gap-2.5">
          <img src="/images/logo-mark-dark-96.png" alt="" width={36} height={36} className="h-9 w-9" />
          <span className="text-lg font-semibold tracking-[-0.01em] text-white">Mediacrater</span>
        </a>

        <h1 className="mt-20 max-w-[16ch] bg-[linear-gradient(180deg,#ffffff_0%,#b9bfc9_100%)] bg-clip-text text-[2.75rem] font-medium leading-[1.05] tracking-[-0.045em] text-transparent">{heading}</h1>
        <p className="mt-5 max-w-[42ch] text-[1.0625rem] leading-relaxed text-[#a3aab5]">{subheading}</p>
      </div>

      <div>
        <p className="mb-4 text-sm text-[#a3aab5]">Feedback from media buyers on the idea, July 2025</p>
        <ul className="space-y-4">
          {quotes.map((t) => (
            <li key={t.name} className="max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl">
              <p className="text-[1.0625rem] leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              <p className="mt-2 text-sm text-[#a3aab5]">
                {t.name}, {t.role}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
