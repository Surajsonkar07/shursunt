"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Crosshair } from "lucide-react";
import { Panel } from "@/components/terminal/Panel";
import { CandleChart } from "@/components/terminal/CandleChart";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { Change, PriceCell } from "@/components/terminal/Price";
import { DataState } from "@/components/terminal/DataState";
import { Badge } from "@/components/ui/badge";
import { WatchButton } from "./WatchButton";
import { SignalRunner } from "@/components/signals/SignalRunner";
import { SignalReport } from "@/components/signals/SignalReport";
import { levelsFor } from "@/components/signals/SignalsWorkspace";
import { useMarketList, useNews } from "@/hooks/useMarket";
import { fmtAgo, fmtClockIST, fmtCompact, fmtPrice } from "@/lib/format";
import type { AssetType, Quote } from "@/lib/market/types";
import type { SignalResult } from "@/lib/market/signal";
import { cn } from "@/lib/utils";

export function AssetView({ symbol, type, initial }: { symbol: string; type: AssetType; initial: Quote | null }) {
    const list = useMarketList(type);
    const [result, setResult] = useState<SignalResult | null>(null);
    const isIndex = symbol.startsWith("^");
    const quote = useMemo(
        () => list.data?.items.find((q) => q.symbol === symbol || q.id.toLowerCase() === symbol.toLowerCase()) ?? initial,
        [list.data, symbol, initial],
    );
    const news = useNews();
    const related = (news.data?.items ?? []).filter((n) => n.related_symbols.includes(symbol) || n.title.toUpperCase().includes(symbol)).slice(0, 5);
    const range = quote && quote.high_24h > quote.low_24h ? ((quote.current_price - quote.low_24h) / (quote.high_24h - quote.low_24h)) * 100 : null;
    const display = quote?.symbol ?? symbol;

    return (
        <div className="space-y-4">
            <Link href={type === "crypto" ? "/crypto" : "/stocks"} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" aria-hidden /> {type === "crypto" ? "Crypto" : "NSE equities"}
            </Link>

            <header className="flex flex-col gap-4 border-b pb-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                    <AssetAvatar symbol={display} image={quote?.image} size={44} />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="num text-2xl font-bold sm:text-3xl">{display.replace(/^\^/, "")}</h1>
                            <Badge>{type === "crypto" ? "Crypto · USD" : isIndex ? "Index" : "NSE · INR"}</Badge>
                        </div>
                        <p className="truncate text-[13px] text-muted-foreground">{quote?.name ?? (isIndex ? "Benchmark index" : "Instrument")}</p>
                    </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-end gap-2 sm:flex-nowrap sm:gap-4">
                    {quote ? (
                        <div className="w-full sm:w-auto sm:text-right">
                            <PriceCell value={quote.current_price} type={type} className="text-2xl font-semibold sm:text-3xl" />
                            <div className="flex items-center gap-2 text-[13px] sm:justify-end">
                                <Change value={quote.price_change_percentage_24h} />
                                {quote.change_abs != null && (
                                    <span className={cn("num", quote.change_abs >= 0 ? "text-up" : "text-down")}>
                                        {quote.change_abs >= 0 ? "+" : ""}
                                        {fmtPrice(quote.change_abs, type)}
                                    </span>
                                )}
                                <span className="text-faint">24h</span>
                            </div>
                        </div>
                    ) : (
                        !isIndex && <span className="text-[13px] text-muted-foreground">No live quote — chart below uses exchange history.</span>
                    )}
                    <Link
                        href={`/expert?symbol=${encodeURIComponent(symbol)}&type=${type}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
                    >
                        <Crosshair className="size-4" aria-hidden /> Trader desk
                    </Link>
                    {quote && !isIndex && <WatchButton quote={quote} withLabel />}
                </div>
            </header>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <Panel title="Price chart" subtitle={type === "crypto" ? "Binance USDT pair, Yahoo fallback" : "Yahoo Finance NSE (.NS), BSE fallback"} className="xl:col-span-8">
                    <CandleChart symbol={symbol} type={type} defaultInterval={type === "crypto" ? "4h" : "1d"} height={420} levels={result ? levelsFor(result) : undefined} emas={[9, 21, 50, 200]} />
                </Panel>

                <div className="min-w-0 space-y-4 xl:col-span-4">
                    {quote && (
                        <Panel title="Key figures">
                            <dl className="grid grid-cols-2 divide-x divide-y text-[13px] [&>div]:border-border">
                                {[
                                    ["Day high", fmtPrice(quote.high_24h, type)],
                                    ["Day low", fmtPrice(quote.low_24h, type)],
                                    ["Market cap", fmtCompact(quote.market_cap, type)],
                                    ["Volume", fmtCompact(quote.volume, "crypto")],
                                    ["Rank", quote.market_cap_rank ? `#${quote.market_cap_rank}` : "—"],
                                    ["Quote", quote.live ? "Live this minute" : quote.updated_at ? `Cached ${fmtClockIST(quote.updated_at)}` : "Cached"],
                                ].map(([k, v]) => (
                                    <div key={k} className="px-3 py-2.5">
                                        <dt className="label">{k}</dt>
                                        <dd className="num mt-0.5 font-medium">{v}</dd>
                                    </div>
                                ))}
                            </dl>
                            {range != null && (
                                <div className="border-t px-3 py-3">
                                    <div className="label mb-1.5">Position in day range</div>
                                    <div className="relative h-1.5 rounded-full bg-gradient-to-r from-down/60 via-surface-3 to-up/60">
                                        <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-foreground" style={{ left: `${range}%` }} />
                                    </div>
                                </div>
                            )}
                        </Panel>
                    )}

                    {!isIndex && (
                        <Panel title="Signal" subtitle="Eight-model confluence on this instrument" bodyClassName="p-3 sm:p-4">
                            <SignalRunner defaultType={type} defaultSymbol={display} lockSymbol compact onResult={(r) => setResult(r)} />
                        </Panel>
                    )}
                </div>
            </div>

            {result && (
                <Panel title={`${display} · signal result`} subtitle="Levels are drawn on the chart above">
                    <SignalReport r={result} symbol={display} />
                </Panel>
            )}

            <Panel title="Related headlines">
                {news.isLoading ? (
                    <div className="space-y-2 p-3">
                        <span className="skeleton block h-4 w-3/4" />
                        <span className="skeleton block h-4 w-1/2" />
                    </div>
                ) : related.length ? (
                    <ul className="divide-y">
                        {related.map((n) => (
                            <li key={n.url}>
                                <a href={n.url} target="_blank" rel="noopener noreferrer" className="block px-3 py-2.5 hover:bg-surface-2 sm:px-4">
                                    <span className="text-[13px]">{n.title}</span>
                                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                        {n.source} · {fmtAgo(n.published_at)} · {n.sentiment_label.toLowerCase()}
                                    </span>
                                </a>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <DataState compact title={`No recent headlines mention ${display.replace(/^\^/, "")}`}>
                        Headlines come from Moneycontrol and Economic Times RSS and are matched by symbol.
                    </DataState>
                )}
            </Panel>
        </div>
    );
}
