import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import { Inter, Inter_Tight } from "next/font/google";
import { Logo, Wordmark } from "@/components/Logo";
import { SearchLink } from "@/components/SearchLink";
import { PrivacySettingsLink } from "@/components/PrivacySettingsLink";
import { SITE_NAME, SITE_URL, STRAPLINE } from "@/lib/site";
import { ADSENSE_CLIENT } from "@/lib/ads";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google from visitors.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-inter-tight",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}: ${STRAPLINE}`,
    template: `%s · ${SITE_NAME}`,
  },
  description:
    "A score out of 100 for any direct UK rail route, worked out from up to a year of National Rail punctuality data.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${interTight.variable}`}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-slate-200/80 bg-white/70 backdrop-blur sticky top-0 z-20">
          <div className="mx-auto max-w-5xl px-4 py-2 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <Logo size={30} />
              <span className="flex flex-col leading-tight">
                <Wordmark className="text-[17px] leading-tight" />
                <span className="text-[11px] text-slate-500">{STRAPLINE}</span>
              </span>
            </Link>
            <nav className="flex items-center gap-4 sm:gap-5 text-sm font-medium text-slate-600">
              <SearchLink className="hidden sm:block hover:text-emerald-600 transition-colors" />
              <Link
                href="/connection"
                className="hidden sm:block hover:text-emerald-600 transition-colors"
              >
                Connections
              </Link>
              <Link
                href="/map"
                className="hidden md:block hover:text-emerald-600 transition-colors"
              >
                Map
              </Link>
              <Link
                href="/operators"
                className="hidden sm:block hover:text-emerald-600 transition-colors"
              >
                Operators
              </Link>
              <Link
                href="/leaderboard"
                className="hover:text-emerald-600 transition-colors"
              >
                Leaderboard
              </Link>
              <Link
                href="/reports"
                className="hidden lg:block hover:text-emerald-600 transition-colors"
              >
                Reports
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-slate-200/80 px-4 py-5 text-center text-xs text-slate-400">
          <p>
            Scores come from National Rail&apos;s historical performance data.
            Tube journeys are Powered by TfL Open Data.
          </p>
          <p className="mt-1">
            {SITE_NAME} is independent and not affiliated with National Rail,
            Network Rail, TfL or any train operator.
          </p>
          <nav className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Link href="/reports" className="hover:text-slate-600 transition-colors">
              Monthly reports
            </Link>
            <Link href="/privacy" className="hover:text-slate-600 transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-slate-600 transition-colors">
              Terms
            </Link>
            <PrivacySettingsLink className="hover:text-slate-600 transition-colors" />
          </nav>
        </footer>
        <Analytics />
        {/* AdSense, and with it Google's consent message for UK/EEA visitors
            (see lib/ads.ts). Not rendered at all while ads are off. */}
        {ADSENSE_CLIENT && (
          <Script
            id="adsense"
            async
            strategy="afterInteractive"
            crossOrigin="anonymous"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          />
        )}
      </body>
    </html>
  );
}
