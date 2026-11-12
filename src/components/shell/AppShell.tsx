"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { motion } from "motion/react";
import { MoreHorizontal, PanelLeftClose, PanelLeftOpen, Search, WifiOff } from "lucide-react";
import { Link, usePathname } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useMarketList } from "@/hooks/useMarket";
import { nseSession, fmtTimeIST } from "@/lib/format";
import { NAV, MOBILE_TABS, GROUP_LABEL, type NavItem } from "./nav";
import { Wordmark, LogoMark } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { IndexTape } from "./IndexTape";
import { StatusMenu } from "./StatusMenu";
import { AccountMenu } from "./AccountMenu";
import { CommandPalette } from "./CommandPalette";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { LanguageMenu } from "./LanguageMenu";

function useNavLabel() {
    const t = useTranslations("Navigation");
    return (n: NavItem) => (t.has(n.key) ? t(n.key) : n.fallback);
}

function isActive(pathname: string, href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
}

function SessionClock() {
    const [now, setNow] = useState<Date | null>(null);
    useEffect(() => {
        // Client clock only — avoids a server/client time mismatch on hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setNow(new Date());
        const t = setInterval(() => setNow(new Date()), 30_000);
        return () => clearInterval(t);
    }, []);
    if (!now) return <span className="skeleton hidden h-3 w-24 lg:block" aria-hidden />;
    const s = nseSession(now);
    return (
        <span className="hidden items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground lg:inline-flex" title="NSE cash session 09:15–15:30 IST, Mon–Fri">
            <span aria-hidden className={cn("size-1.5 rounded-full", s.open ? "bg-up" : "bg-faint")} />
            {s.label}
            <span className="num text-faint">{fmtTimeIST(now)} IST</span>
        </span>
    );
}

function Rail({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
    const pathname = usePathname();
    const label = useNavLabel();
    const { user, isAdmin } = useAuth();
    const groups = (["analysis", "markets", "account"] as const).map((g) => ({
        g,
        items: NAV.filter((n) => n.group === g && (!n.signedInOnly || user) && (!n.adminOnly || isAdmin)),
    }));

    return (
        <aside
            className={cn(
                "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-surface transition-[width] duration-200 ease-out md:flex",
                collapsed ? "w-16" : "w-16 xl:w-[232px]",
            )}
            aria-label="Main navigation"
        >
            <div className={cn("flex h-12 items-center border-b px-4", collapsed && "justify-center px-0")}>
                <Link href="/dashboard" className="flex items-center" aria-label="ShursunT home">
                    {collapsed ? <LogoMark /> : (
                        <>
                            <LogoMark className="xl:hidden" />
                            <Wordmark className="hidden xl:inline-flex" />
                        </>
                    )}
                </Link>
            </div>
            <nav className="flex-1 overflow-y-auto px-2 py-3">
                {groups.map(({ g, items }) =>
                    items.length ? (
                        <div key={g} className="mb-4">
                            <div className={cn("label px-2 pb-1", collapsed ? "sr-only" : "sr-only xl:not-sr-only xl:block")}>{GROUP_LABEL[g]}</div>
                            <ul className="space-y-px">
                                {items.map((n) => {
                                    const active = isActive(pathname, n.href);
                                    return (
                                        <li key={n.href}>
                                            <Link
                                                href={n.href}
                                                aria-current={active ? "page" : undefined}
                                                title={label(n)}
                                                className={cn(
                                                    "group relative flex h-9 items-center gap-3 rounded-sm px-2.5 text-[13px] font-medium transition-colors",
                                                    collapsed ? "justify-center" : "justify-center xl:justify-start",
                                                    active ? "bg-primary-soft text-foreground" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                                                )}
                                            >
                                                {active && <motion.span layoutId="rail-active" className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary" />}
                                                <n.icon className={cn("size-[18px] shrink-0", active && "text-primary")} aria-hidden />
                                                <span className={cn(collapsed ? "sr-only" : "sr-only xl:not-sr-only")}>{label(n)}</span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ) : null,
                )}
            </nav>
            <div className={cn("hidden border-t p-2 xl:flex", collapsed && "xl:justify-center")}>
                <button
                    type="button"
                    onClick={onToggle}
                    className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-[12px] text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                    aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
                >
                    {collapsed ? <PanelLeftOpen className="mx-auto size-4" /> : <PanelLeftClose className="size-4" />}
                    {!collapsed && "Collapse"}
                </button>
            </div>
        </aside>
    );
}

function MobileTabs({ onMore }: { onMore: () => void }) {
    const pathname = usePathname();
    const label = useNavLabel();
    const tabs = MOBILE_TABS.map((h) => NAV.find((n) => n.href === h)!).filter(Boolean);
    const moreActive = !tabs.some((t) => isActive(pathname, t.href));
    return (
        <nav
            aria-label="Primary"
            className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85 md:hidden"
        >
            <ul className="grid grid-cols-5">
                {tabs.map((n) => {
                    const active = isActive(pathname, n.href);
                    return (
                        <li key={n.href}>
                            <Link
                                href={n.href}
                                aria-current={active ? "page" : undefined}
                                className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium", active ? "text-primary" : "text-muted-foreground")}
                            >
                                <n.icon className="size-5" aria-hidden />
                                <span className="max-w-full truncate px-1">{label(n)}</span>
                            </Link>
                        </li>
                    );
                })}
                <li>
                    <button
                        type="button"
                        onClick={onMore}
                        className={cn("flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium", moreActive ? "text-primary" : "text-muted-foreground")}
                    >
                        <MoreHorizontal className="size-5" aria-hidden />
                        More
                    </button>
                </li>
            </ul>
        </nav>
    );
}

function MoreSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
    const pathname = usePathname();
    const label = useNavLabel();
    const { user, isAdmin } = useAuth();
    const items = NAV.filter((n) => !MOBILE_TABS.includes(n.href) && (!n.signedInOnly || user) && (!n.adminOnly || isAdmin));
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="bottom" title="More">
                <ul className="grid grid-cols-3 gap-2 p-3">
                    {items.map((n) => (
                        <li key={n.href}>
                            <Link
                                href={n.href}
                                onClick={() => onOpenChange(false)}
                                className={cn(
                                    "flex h-20 flex-col items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium",
                                    isActive(pathname, n.href) ? "border-primary bg-primary-soft text-foreground" : "text-muted-foreground",
                                )}
                            >
                                <n.icon className="size-5" aria-hidden />
                                {label(n)}
                            </Link>
                        </li>
                    ))}
                </ul>
                <div className="flex items-center justify-between border-t px-4 py-3">
                    <span className="text-[13px] text-muted-foreground">Theme</span>
                    <ThemeToggle />
                </div>
                <div className="flex items-center justify-between border-t px-4 py-3">
                    <span className="text-[13px] text-muted-foreground">Language</span>
                    <LanguageMenu />
                </div>
            </SheetContent>
        </Sheet>
    );
}

export function AppShell({ children }: { children: React.ReactNode }) {
    const [collapsed, setCollapsed] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [moreOpen, setMoreOpen] = useState(false);
    const { isGuest, isNetworkBlocked, configured } = useAuth();
    const pathname = usePathname();

    // Warm both market lists so search, the tape and watchlists have prices immediately.
    useMarketList("stock");
    useMarketList("crypto");

    useEffect(() => {
        try {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setCollapsed(localStorage.getItem("shursunt.rail") === "collapsed");
        } catch {
            /* ignore */
        }
    }, []);
    const toggle = () => {
        setCollapsed((c) => {
            try {
                localStorage.setItem("shursunt.rail", c ? "open" : "collapsed");
            } catch {
                /* ignore */
            }
            return !c;
        });
    };

    return (
        <div className="flex min-h-dvh">
            <a href="#main" className="sr-only z-[60] rounded-sm bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
                Skip to content
            </a>
            <Rail collapsed={collapsed} onToggle={toggle} />
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
                    <div className="flex h-12 items-center gap-2 px-3 sm:px-4">
                        <Link href="/dashboard" className="md:hidden" aria-label="ShursunT home">
                            <Wordmark />
                        </Link>
                        <IndexTape className="hidden flex-1 md:flex" />
                        <div className="ml-auto flex items-center gap-1">
                            <SessionClock />
                            <button
                                type="button"
                                onClick={() => setPaletteOpen(true)}
                                className="flex h-8 items-center gap-2 rounded-sm border bg-surface px-2 text-[12px] text-muted-foreground hover:border-border-strong hover:text-foreground sm:w-48"
                                aria-label="Search instruments and pages"
                            >
                                <Search className="size-4" aria-hidden />
                                <span className="hidden sm:inline">Search</span>
                                <kbd className="num ml-auto hidden rounded-[3px] border px-1 text-[10px] sm:inline">Ctrl K</kbd>
                            </button>
                            <StatusMenu />
                            <ThemeToggle compact className="hidden md:grid" />
                            <AccountMenu />
                        </div>
                    </div>
                    <IndexTape className="border-t md:hidden" />
                </header>

                {(isNetworkBlocked || isGuest || !configured) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-warn-soft px-3 py-1.5 text-[12px] text-foreground sm:px-4">
                        {isNetworkBlocked ? (
                            <>
                                <WifiOff className="size-3.5 text-warn" aria-hidden />
                                <span>Supabase is unreachable from this network. Market data still works; sign-in and saved data are paused.</span>
                            </>
                        ) : !configured ? (
                            <span>Local mode: Supabase is not configured, so accounts and saved signals are off. Everything else works.</span>
                        ) : (
                            <>
                                <span>Guest mode — your watchlist is kept in this browser and signals are not saved.</span>
                                <Link href="/signup" className="font-semibold text-primary underline-offset-2 hover:underline">
                                    Create a free account
                                </Link>
                            </>
                        )}
                    </div>
                )}

                <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1600px] flex-1 px-3 pb-24 pt-4 outline-none sm:px-4 md:pb-8 lg:px-6">
                    <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
                        {children}
                    </motion.div>
                </main>
                <footer className="hidden border-t px-6 py-3 text-[11px] text-faint md:block">
                    Market data from Yahoo Finance, CoinGecko and Binance, delayed up to a few minutes. Signals are model output for research — not investment advice. ShursunT does not place trades.
                </footer>
            </div>
            <MobileTabs onMore={() => setMoreOpen(true)} />
            <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />
            <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        </div>
    );
}
