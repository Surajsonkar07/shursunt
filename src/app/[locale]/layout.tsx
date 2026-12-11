import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "@/app/globals.css";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { SerwistProvider } from "@serwist/turbopack/react";
import { routing } from "@/i18n/routing";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { AuthProvider } from "@/context/AuthContext";
import { AppToaster } from "@/components/providers/AppToaster";
import { MotionProvider } from "@/components/providers/MotionProvider";
import JsonLd from "@/components/seo/JsonLd";

// Bricolage is a variable font: one file covers every weight. Mono (numbers) is not preloaded
// so it never competes with the LCP text on slow connections; it swaps in a moment later.
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap", adjustFontFallback: true });
const sans = IBM_Plex_Sans({ subsets: ["latin"], variable: "--font-plex-sans", display: "swap", weight: ["400", "500", "600"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-plex-mono", display: "swap", weight: ["400", "500", "600"], preload: false });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://shursunt.com";

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    // Chart app: pinch gestures belong to the charts (touch-action: none there),
    // not to browser page-zoom. Android Chrome honours this; iOS Safari relies
    // on the chart-level touch-action above.
    maximumScale: 1,
    userScalable: false,
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#fbf9f4" },
        { media: "(prefers-color-scheme: dark)", color: "#141619" },
    ],
};

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: {
        template: "%s · ShursunT",
        default: "ShursunT — market analysis terminal for NSE, crypto and IPOs",
    },
    description:
        "Live NSE and crypto prices, candlestick charts, model-driven buy/sell/hold signals, IPO GMP tracking, mutual fund search and AI research — in one dense, fast terminal. Analysis only; no trading.",
    applicationName: "ShursunT",
    keywords: ["NSE", "Nifty 50", "Sensex", "crypto", "IPO GMP", "mutual funds", "technical analysis", "AI signals", "India"],
    openGraph: {
        type: "website",
        siteName: "ShursunT",
        title: "ShursunT — market analysis terminal",
        description: "Live NSE and crypto prices, charts, model-driven signals and IPO tracking. Analysis only.",
        url: SITE_URL,
    },
    twitter: { card: "summary_large_image", title: "ShursunT", description: "Market analysis terminal for NSE, crypto and IPOs." },
    appleWebApp: { capable: true, title: "ShursunT", statusBarStyle: "black-translucent" },
    formatDetection: { telephone: false },
    icons: {
        icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
        apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
    },
};

export function generateStaticParams() {
    return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) notFound();
    setRequestLocale(locale);
    const messages = await getMessages();

    return (
        <html lang={locale} suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
            <body>
                <JsonLd />
                <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
                    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
                        <NextIntlClientProvider messages={messages} locale={locale}>
                            <QueryProvider>
                                <AuthProvider>
                                    <MotionProvider>{children}</MotionProvider>
                                    <AppToaster />
                                </AuthProvider>
                            </QueryProvider>
                        </NextIntlClientProvider>
                    </ThemeProvider>
                </SerwistProvider>
            </body>
        </html>
    );
}
