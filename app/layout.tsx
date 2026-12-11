//app/layout.tsx
import React from "react"
import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import { Analytics } from "@vercel/analytics/next"
import { GoogleTag } from "@/components/google-tag"
import { ThemeProvider } from "@/components/theme-provider"
import "./globals.css"

// Geist for everything: headlines at a medium weight with tight tracking,
// body and UI at regular weight.
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
})

// Timecodes and other tabular data only.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
})

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f6" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL("https://mediacrater.com"),

  title: "Video Ad Policy Checker for Meta & TikTok | Mediacrater",
  description:
    "Scan video and image ads for likely Meta, TikTok, YouTube, Pinterest and X policy issues before you upload. Get timestamped findings and suggested fixes.",
  applicationName: "Mediacrater",
  authors: [{ name: "Mediacrater" }],
  creator: "Mediacrater",
  publisher: "Mediacrater",

  openGraph: {
    title: "Video Ad Policy Checker: Scan Before You Upload | Mediacrater",
    description: "Scan video ads for policy issues before uploading. Get timestamped findings and suggested fixes.",
    type: "website",
    locale: "en_US",
    siteName: "Mediacrater",
    url: "https://mediacrater.com",
    images: [
      {
        url: "/images/og-image.png",
        width: 1200,
        height: 630,
        alt: "Mediacrater: scan video ads for policy issues before uploading",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Mediacrater: Video Ad Policy Checker",
    description: "Scan video ads for policy issues before uploading. Get timestamped findings and suggested fixes.",
    images: ["/images/og-image.png"],
  },

  robots: {
    index: true,
    follow: true,
  },

  // Small copies of the logo (the originals are over 500 KB each).
  icons: {
    icon: [
      { url: "/images/logo-mark-192.png", type: "image/png", sizes: "192x192" },
      { url: "/images/logo-mark-dark-192.png", type: "image/png", sizes: "192x192", media: "(prefers-color-scheme: dark)" },
    ],
    apple: [{ url: "/images/logo-mark-180-solid.png", sizes: "180x180" }],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable}`}
    >
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
        <Analytics />
        <GoogleTag />
      </body>
    </html>
  )
}
