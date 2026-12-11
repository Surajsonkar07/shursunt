import Link from "next/link";
import { Wordmark } from "@/components/shell/Logo";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { Button } from "@/components/ui/button";
import { SiteMobileMenu } from "./SiteMobileMenu";

export const SITE_LINKS = [
    { href: "/market", label: "Markets" },
    { href: "/expert", label: "Trader desk" },
    { href: "/predictions", label: "Signals" },
    { href: "/ipo", label: "IPOs" },
    { href: "/mutual-funds", label: "Funds" },
    { href: "/blog", label: "Journal" },
];

export function SiteHeader() {
    return (
        <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
            <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
                <Link href="/" aria-label="ShursunT home">
                    <Wordmark />
                </Link>
                <nav aria-label="Site" className="hidden md:block">
                    <ul className="flex items-center gap-5 text-[13px] text-muted-foreground">
                        {SITE_LINKS.map((l) => (
                            <li key={l.href}>
                                <Link href={l.href} className="hover:text-foreground">
                                    {l.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
                <div className="ml-auto flex items-center gap-1 sm:gap-2">
                    <ThemeToggle compact />
                    <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
                        <Link href="/login" prefetch={false}>Sign in</Link>
                    </Button>
                    <Button asChild size="sm" variant="primary">
                        <Link href="/dashboard">
                            <span className="hidden min-[380px]:inline">Open terminal</span>
                            <span className="min-[380px]:hidden">Terminal</span>
                        </Link>
                    </Button>
                    <SiteMobileMenu />
                </div>
            </div>
        </header>
    );
}

export function SiteFooter() {
    return (
        <footer className="border-t">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
                <div>
                    <Wordmark />
                    <p className="mt-3 max-w-sm text-[13px] text-muted-foreground">
                        Market analysis for NSE equities, crypto, IPOs and mutual funds. Built in India. Analysis only — no broker connection, no order placement, not investment advice.
                    </p>
                </div>
                <div>
                    <div className="label mb-2">Terminal</div>
                    <ul className="space-y-1.5 text-[13px]">
                        {SITE_LINKS.slice(0, 4).map((l) => (
                            <li key={l.href}>
                                <Link href={l.href} className="text-muted-foreground hover:text-foreground">
                                    {l.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <div className="label mb-2">More</div>
                    <ul className="space-y-1.5 text-[13px]">
                        <li>
                            <Link href="/blog" className="text-muted-foreground hover:text-foreground">
                                Journal
                            </Link>
                        </li>
                        <li>
                            <Link href="/billing" className="text-muted-foreground hover:text-foreground">
                                Plans
                            </Link>
                        </li>
                        <li>
                            <Link href="/signup" prefetch={false} className="text-muted-foreground hover:text-foreground">
                                Create account
                            </Link>
                        </li>
                    </ul>
                </div>
            </div>
            <div className="border-t">
                <p className="mx-auto max-w-6xl px-4 py-4 text-[11px] text-faint sm:px-6">
                    © {new Date().getFullYear()} ShursunT. Prices from Yahoo Finance, CoinGecko, Binance, Groww and AMFI (via mfapi.in); may be delayed.
                </p>
            </div>
        </footer>
    );
}
