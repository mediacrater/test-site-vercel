// lib/support-email.ts
//
// The one place the support email address lives. Set NEXT_PUBLIC_SUPPORT_EMAIL
// in Vercel (Production, Preview and Development) to change it everywhere.
//
// NEXT_PUBLIC_ values are written into the site when it is built, so after
// changing the variable, redeploy for the new address to show up.
// If the variable is missing or empty, the current address is used, so a
// missing setting never leaves an empty "mailto:" link on the site.

const FALLBACK_SUPPORT_EMAIL = 'hello.mediacrater@gmail.com';

export const SUPPORT_EMAIL: string =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || FALLBACK_SUPPORT_EMAIL;

export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
