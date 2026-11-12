"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Play } from "lucide-react";
import { motion } from "motion/react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { CandleChart } from "@/components/terminal/CandleChart";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { DataState, SampleBadge } from "@/components/terminal/DataState";
import { Change } from "@/components/terminal/Price";
import { QuoteList, QuoteListSkeleton } from "@/components/market/QuoteList";
import { SideBadge } from "@/components/signals/SignalReport";
import { useIndices, useIpoBoard, useMarketList, useNews } from "@/hooks/useMarket";
import { useSignalHistory } from "@/hooks/useSignals";
import { useWatchlist, keyOf } from "@/hooks/useWatchlist";
import { useAuth } from "@/context/AuthContext";
import { fmtAgo, fmtNumber, fmtPrice, fmtDateIST } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Quote } from "@/lib/market/types";

function IndexStrip() {
    const { data, isLoading } = useIndices();
    const items = data?.items ?? [];
    return (
        <section aria-label="Benchmark indices" className="panel grid grid-flow-col auto-cols-[minmax(160px,1fr)] overflow-x-auto no-scrollbar divide-x">
            {isLoading
                ? Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="space-y-2 p-3">
                          <span className="skeleton block h-3 w-20" />
                          <span className="skeleton block h-5 w-28" />
                      </div>
                  ))
                : items.map((i, idx) => {
                      const range = i.high && i.low && i.high > i.low ? ((i.value - i.low) / (i.high - i.low)) * 100 : null;
                      return (
                          <motion.div
                              key={i.symbol}
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: idx * 0.03 }}
                              className="min-w-0 p-3"
                          >
                              <div className="flex items-center justify-between gap-2">
                                  <span className="label truncate">{i.name}</span>
                                  {i.sample && <SampleBadge label="Sample" />}
                              </div>
                              <div className="num mt-1 text-lg font-semibold">{fmtNumber(i.value)}</div>
                              <div className="num flex items-center gap-2 text-xs">
                                  <Change value={i.changePercent} />
                                  <span className={cn(i.change >= 0 ? "text-up" : "text-down")}>
                                      {i.change >= 0 ? "+" : ""}
                                      {fmtNumber(i.change)}
                                  </span>
                              </div>
                              {range != null && (
                                  <div className="mt-2" title={`Day range ${fmtNumber(i.low)} – ${fmtNumber(i.high)}`}>
                                      <div className="relative h-1 rounded-full bg-surface-3">
                                          <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" style={{ left: `${range}%` }} />
                                      </div>
                                      <div className="num mt-1 flex justify-between text-[10px] text-faint">
                                          <span>{fmtNumber(i.low, 0)}</span>
                                          <span>{fmtNumber(i.high, 0)}</span>
                                      </div>
                                  </div>
                              )}
                          </motion.div>
                      );
                  })}
        </section>
    );
}

const CHARTS = [
    { value: "^NSEI", label: "NIFTY 50", type: "stock" as const },
    { value: "^NSEBANK", label: "BANK", type: "stock" as const },
    { value: "BTC", label: "BTC", type: "crypto" as const },
    { value: "ETH", label: "ETH", type: "crypto" as const },
];

function Breadth({ items }: { items: Quote[] }) {
    const live = items.filter((i) => i.live);
    const adv = live.filter((i) => i.price_change_percentage_24h > 0).length;
    const dec = live.filter((i) => i.price_change_percentage_24h < 0).length;
    const total = adv + dec || 1;
    return (
        <div className="px-3 py-3 sm:px-4">
            <div className="flex items-baseline justify-between">
                <span className="label">NIFTY 50 breadth</span>
                <span className="num text-[11px] text-muted-foreground">
                    {adv} adv · {dec} dec
                </span>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`${adv} advancing, ${dec} declining`}>
                <span className="h-full bg-up transition-[width] duration-500" style={{ width: `${(adv / total) * 100}%` }} />
                <span className="h-full bg-down transition-[width] duration-500" style={{ width: `${(dec / total) * 100}%` }} />
            </div>
        </div>
    );
}

export function Overview() {
    const { user, profile } = useAuth();
    const [chart, setChart] = useState(CHARTS[0].value);
    const [moverTab, setMoverTab] = useState<"gainers" | "losers">("gainers");
    const stocks = useMarketList("stock");
    const crypto = useMarketList("crypto");
    const watch = useWatchlist();
    const signals = useSignalHistory("stock");
    const cryptoSignals = useSignalHistory("crypto");
    const ipo = useIpoBoard();
    const news = useNews();

    const liveStocks = useMemo(() => (stocks.data?.items ?? []).filter((s) => s.live), [stocks.data]);
    const movers = useMemo(() => {
        const sorted = [...liveStocks].sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h);
        return moverTab === "gainers" ? sorted.slice(0, 6) : sorted.reverse().slice(0, 6);
    }, [liveStocks, moverTab]);
    const cryptoMovers = useMemo(
        () => [...(crypto.data?.items ?? [])].slice(0, 30).sort((a, b) => Math.abs(b.price_change_percentage_24h) - Math.abs(a.price_change_percentage_24h)).slice(0, 6),
        [crypto.data],
    );
    const allQuotes = useMemo(() => {
        const m = new Map<string, Quote>();
        for (const q of [...(stocks.data?.items ?? []), ...(crypto.data?.items ?? [])]) m.set(keyOf(q.asset_type, q.symbol), q);
        return m;
    }, [stocks.data, crypto.data]);
    const watchRows = watch.items
        .map((w) => allQuotes.get(keyOf(w.asset_type, w.symbol)) ?? { id: w.coin_id, symbol: w.symbol, name: w.name, image: w.image ?? null, current_price: NaN, price_change_percentage_24h: NaN, high_24h: 0, low_24h: 0, asset_type: w.asset_type })
        .slice(0, 6);
    const recentSignals = [...(signals.data?.rows ?? []), ...(cryptoSignals.data?.rows ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
    const activeChart = CHARTS.find((c) => c.value === chart)!;
    const name = profile?.full_name?.split(" ")[0] || user?.email?.split("@")[0];

    return (
        <div className="space-y-4">
            <PageHeader
                kicker={fmtDateIST(new Date())}
                title={name ? `Good to see you, ${name}` : "Market overview"}
                description="Benchmarks, breadth and movers from the live feeds, with your watchlist and latest signals alongside."
                actions={
                    <>
                        <Button asChild variant="primary" size="sm">
                            <Link href="/predictions">
                                <Play aria-hidden /> Run a signal
                            </Link>
                        </Button>
                        <Button asChild size="sm">
                            <Link href="/market">Open screener</Link>
                        </Button>
                    </>
                }
            />

            <IndexStrip />

            <div className="grid gap-4 lg:grid-cols-12">
                <Panel
                    className="lg:col-span-8"
                    title={activeChart.label}
                    actions={<Segmented label="Chart instrument" size="xs" value={chart} options={CHARTS} onChange={setChart} />}
                >
                    <CandleChart key={chart} symbol={chart} type={activeChart.type} defaultInterval="1d" height={340} />
                </Panel>

                <Panel
                    className="lg:col-span-4"
                    title="NSE movers"
                    subtitle={stocks.data ? `${stocks.data.liveSource} · ${fmtAgo(stocks.data.updatedAt)}` : undefined}
                    actions={
                        <Segmented
                            label="Movers"
                            size="xs"
                            value={moverTab}
                            options={[
                                { value: "gainers", label: "Gainers" },
                                { value: "losers", label: "Losers" },
                            ]}
                            onChange={setMoverTab}
                        />
                    }
                >
                    {stocks.isLoading ? (
                        <QuoteListSkeleton rows={6} />
                    ) : liveStocks.length ? (
                        <>
                            <Breadth items={liveStocks} />
                            <div className="border-t">
                                <QuoteList items={movers} />
                            </div>
                        </>
                    ) : (
                        <DataState kind="offline" title="Live NSE quotes unavailable">
                            {stocks.data?.notes[0] ?? "Yahoo Finance did not respond."} Charts and crypto still work.
                        </DataState>
                    )}
                </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
                <Panel
                    className="lg:col-span-7"
                    title="Latest signals"
                    actions={
                        <Link href="/predictions" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            Signal log <ArrowUpRight className="size-3.5" aria-hidden />
                        </Link>
                    }
                >
                    {signals.isLoading ? (
                        <QuoteListSkeleton rows={4} />
                    ) : recentSignals.length === 0 ? (
                        <DataState title="No signals yet" action={<Button asChild size="sm" variant="primary"><Link href="/predictions">Run your first analysis</Link></Button>}>
                            Pick any NSE stock or crypto pair and the engine returns a BUY/SELL/HOLD call with target, invalidation level and the model votes behind it.
                        </DataState>
                    ) : (
                        <ul className="divide-y">
                            {recentSignals.map((r) => (
                                <li key={r.id}>
                                    <Link href={`/market/${encodeURIComponent(r.symbol)}?type=${r.type}`} className="flex items-center gap-3 px-3 py-2 hover:bg-surface-2 sm:px-4">
                                        <SideBadge side={r.signal} size="sm" />
                                        <span className="num w-24 truncate text-[13px] font-semibold">{r.symbol}</span>
                                        <span className="num hidden text-[11px] text-muted-foreground sm:inline">
                                            {r.timeframe} · {Math.round(r.confidence)}%
                                        </span>
                                        <span className="ml-auto text-right">
                                            <span className="num block text-[13px]">{fmtPrice(r.predicted_price, r.type)}</span>
                                            <Change value={r.change_pct} className="text-[11px]" showArrow={false} />
                                        </span>
                                        <span className="w-14 text-right text-[11px] text-faint">{fmtAgo(r.created_at)}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel
                    className="lg:col-span-5"
                    title="Watchlist"
                    subtitle={watch.mode === "local" ? "Saved in this browser" : undefined}
                    actions={
                        <Link href="/watchlist" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            Manage <ArrowUpRight className="size-3.5" aria-hidden />
                        </Link>
                    }
                >
                    {watch.isLoading ? (
                        <QuoteListSkeleton rows={4} />
                    ) : watchRows.length ? (
                        <QuoteList items={watchRows} />
                    ) : (
                        <DataState title="Nothing on your watchlist">Tap the star on any instrument in the screener or on its chart page to track it here.</DataState>
                    )}
                </Panel>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <Panel title="Crypto · biggest moves (top 30)" subtitle={crypto.data ? `CoinGecko · ${fmtAgo(crypto.data.updatedAt)}` : undefined}>
                    {crypto.isLoading ? <QuoteListSkeleton rows={6} /> : cryptoMovers.length ? <QuoteList items={cryptoMovers} showSpark /> : <DataState kind="offline" title="CoinGecko unavailable">{crypto.data?.notes[0]}</DataState>}
                </Panel>

                <Panel
                    title="IPOs open now"
                    subtitle={ipo.data ? (ipo.data.source === "snapshot" ? "Stored snapshot" : `Groww · ${fmtAgo(ipo.data.updatedAt)}`) : undefined}
                    actions={
                        <Link href="/ipo" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            IPO desk <ArrowUpRight className="size-3.5" aria-hidden />
                        </Link>
                    }
                >
                    {ipo.isLoading ? (
                        <QuoteListSkeleton rows={4} />
                    ) : (ipo.data?.open.length ?? 0) === 0 ? (
                        <DataState title="No issues open for bidding">{ipo.data?.upcoming.length ? `${ipo.data.upcoming.length} upcoming on the IPO desk.` : "Check the IPO desk for upcoming and recently listed issues."}</DataState>
                    ) : (
                        <ul className="divide-y">
                            {ipo.data!.open.slice(0, 5).map((i) => (
                                <li key={i.name} className="flex items-center gap-3 px-3 py-2 sm:px-4">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-[13px] font-semibold">{i.name}</div>
                                        <div className="num text-[11px] text-muted-foreground">
                                            {i.sme ? "SME" : "Mainboard"} · closes {i.closeDate ? fmtDateIST(i.closeDate) : "TBA"}
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <div className="num text-[13px]">{i.priceMax ? `₹${i.priceMin && i.priceMin !== i.priceMax ? `${i.priceMin}–` : ""}${i.priceMax}` : "—"}</div>
                                        <div className="num text-[11px] text-muted-foreground">{i.subscriptionTotal != null ? `${i.subscriptionTotal.toFixed(2)}× subscribed` : i.preApply ? "pre-apply" : ""}</div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel title="Headlines" subtitle="Moneycontrol and Economic Times, scored for tone" className="md:col-span-2 xl:col-span-1">
                    {news.isLoading ? (
                        <QuoteListSkeleton rows={5} />
                    ) : (news.data?.items.length ?? 0) === 0 ? (
                        <DataState kind="offline" title="News feeds unavailable">The RSS feeds did not respond. Sentiment in signals falls back to neutral.</DataState>
                    ) : (
                        <ul className="divide-y">
                            {news.data!.items.slice(0, 6).map((n) => (
                                <li key={n.url}>
                                    <a href={n.url} target="_blank" rel="noopener noreferrer" className="block px-3 py-2.5 hover:bg-surface-2 sm:px-4">
                                        <span className="line-clamp-2 text-[13px] leading-snug">{n.title}</span>
                                        <span className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                                            <span
                                                className={cn(
                                                    "num font-medium",
                                                    n.sentiment_label === "BULLISH" && "text-up",
                                                    n.sentiment_label === "BEARISH" && "text-down",
                                                )}
                                            >
                                                {n.sentiment_label.toLowerCase()}
                                            </span>
                                            · {n.source} · {fmtAgo(n.published_at)}
                                        </span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>
        </div>
    );
}
