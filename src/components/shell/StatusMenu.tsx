"use client";

import { Popover } from "radix-ui";
import { useIntegrationStatus } from "@/hooks/useMarket";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { fmtAgo } from "@/lib/format";

function Row({ label, ok, detail }: { label: string; ok: boolean | null; detail: string }) {
    return (
        <li className="flex items-start gap-2.5 py-1.5">
            <span
                aria-hidden
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", ok === true ? "bg-up" : ok === false ? "bg-down" : "bg-faint")}
            />
            <div className="min-w-0">
                <div className="text-[13px] font-medium">{label}</div>
                <div className="text-[11px] leading-snug text-muted-foreground">{detail}</div>
            </div>
            <span className="sr-only">{ok === true ? "working" : ok === false ? "unavailable" : "unknown"}</span>
        </li>
    );
}

/** Top-bar indicator: are the market feeds, Supabase and the Python engine up? */
export function StatusMenu() {
    const { data, isLoading } = useIntegrationStatus();
    const { isNetworkBlocked } = useAuth();
    const feedsOk = data ? [data.marketFeeds.yahoo, data.marketFeeds.coingecko].filter(Boolean).length : 0;
    const state = isLoading ? "loading" : !data ? "off" : feedsOk === 2 ? "live" : feedsOk === 1 ? "partial" : "off";

    return (
        <Popover.Root>
            <Popover.Trigger
                className="flex h-8 items-center gap-1.5 rounded-sm px-2 text-[11px] font-medium text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                aria-label="Data feed status"
            >
                <span
                    aria-hidden
                    className={cn(
                        "size-1.5 rounded-full",
                        state === "live" && "animate-pulse-dot bg-up",
                        state === "partial" && "bg-warn",
                        state === "off" && "bg-down",
                        state === "loading" && "bg-faint",
                    )}
                />
                <span className="hidden sm:inline">{state === "live" ? "Feeds live" : state === "partial" ? "Partial feed" : state === "off" ? "Feeds down" : "Checking"}</span>
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content align="end" sideOffset={6} className="z-50 w-[min(92vw,320px)] rounded-md border bg-surface p-3 shadow-float">
                    <div className="mb-1 flex items-center justify-between">
                        <span className="label">Data &amp; services</span>
                        {data && <span className="text-[11px] text-faint">checked {fmtAgo(data.checkedAt)}</span>}
                    </div>
                    {!data ? (
                        <p className="py-2 text-[13px] text-muted-foreground">{isLoading ? "Checking services…" : "Status endpoint unavailable."}</p>
                    ) : (
                        <ul className="divide-y">
                            <Row label="Yahoo Finance" ok={data.marketFeeds.yahoo} detail="NSE/BSE quotes, indices and stock charts" />
                            <Row label="CoinGecko" ok={data.marketFeeds.coingecko} detail="Crypto prices, market caps, sparklines" />
                            <Row label="Binance" ok={data.marketFeeds.binance} detail="Crypto candles for charts and signals" />
                            <Row
                                label="Supabase"
                                ok={data.supabase.configured ? (isNetworkBlocked ? false : data.supabase.reachable) : false}
                                detail={
                                    !data.supabase.configured
                                        ? "Not configured — accounts, saved signals and synced lists are off. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
                                        : isNetworkBlocked || data.supabase.reachable === false
                                          ? "Configured but unreachable from here (network or DNS block)."
                                          : "Accounts, watchlists and saved signals"
                                }
                            />
                            <Row
                                label="Python AI engine"
                                ok={data.pythonEngine.online}
                                detail={
                                    data.pythonEngine.online
                                        ? `LSTM + XGBoost + OpenCV at ${data.pythonEngine.url}`
                                        : `Offline (${data.pythonEngine.detail ?? "no response"}). Signals still run on the built-in TypeScript models. Start it with python ai_engine/main.py.`
                                }
                            />
                            <Row
                                label="OpenRouter (AI picks)"
                                ok={data.openrouter}
                                detail={data.openrouter ? "Language-model research for AI picks" : "OPENROUTER_API_KEY not set — AI picks fall back to the quantitative list."}
                            />
                            <Row
                                label="IndianAPI"
                                ok={data.indianApi}
                                detail={data.indianApi ? "Mutual fund search and NSE extras" : "INDIAN_API_KEY not set — mutual fund search is off."}
                            />
                        </ul>
                    )}
                    <p className="mt-2 border-t pt-2 text-[11px] leading-snug text-faint">
                        Analysis only. ShursunT never places orders or moves money.
                    </p>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
