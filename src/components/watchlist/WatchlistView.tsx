"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { CandleChart } from "@/components/terminal/CandleChart";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { Change, PriceCell } from "@/components/terminal/Price";
import { DataState } from "@/components/terminal/DataState";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWatchlist, keyOf, type WatchItem } from "@/hooks/useWatchlist";
import { useMarketList } from "@/hooks/useMarket";
import { useAuth } from "@/context/AuthContext";
import { fmtDateIST } from "@/lib/format";
import type { AssetType, Quote } from "@/lib/market/types";
import { cn } from "@/lib/utils";

type Filter = "all" | AssetType;

export function WatchlistView() {
    const { items, remove, isLoading, mode, error } = useWatchlist();
    const { configured } = useAuth();
    const stocks = useMarketList("stock");
    const crypto = useMarketList("crypto");
    const [filter, setFilter] = useState<Filter>("all");
    const [selected, setSelected] = useState<string | null>(null);

    const quotes = useMemo(() => {
        const m = new Map<string, Quote>();
        for (const q of [...(stocks.data?.items ?? []), ...(crypto.data?.items ?? [])]) m.set(keyOf(q.asset_type, q.symbol), q);
        return m;
    }, [stocks.data, crypto.data]);

    const rows = items.filter((i) => filter === "all" || i.asset_type === filter);
    const active: WatchItem | undefined = rows.find((r) => keyOf(r.asset_type, r.symbol) === selected) ?? rows[0];

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Analysis"
                title="Watchlist"
                description={
                    mode === "local"
                        ? "Kept in this browser. Sign in to sync it to your account."
                        : "Synced to your account. Prices refresh every minute; “since added” compares with the price when you starred it."
                }
                actions={
                    <Segmented
                        label="Filter watchlist"
                        value={filter}
                        options={[
                            { value: "all", label: "All", count: items.length },
                            { value: "stock", label: "NSE", count: items.filter((i) => i.asset_type === "stock").length },
                            { value: "crypto", label: "Crypto", count: items.filter((i) => i.asset_type === "crypto").length },
                        ]}
                        onChange={setFilter}
                    />
                }
            />

            {error && <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[12px]">Could not load the saved watchlist: {error.message}</p>}

            {isLoading ? (
                <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-14 w-full" />
                    ))}
                </div>
            ) : rows.length === 0 ? (
                <Panel>
                    <DataState
                        title={items.length ? "Nothing in this filter" : "Your watchlist is empty"}
                        action={
                            <div className="flex gap-2">
                                <Button asChild variant="primary" size="sm">
                                    <Link href="/stocks">Browse NSE</Link>
                                </Button>
                                <Button asChild size="sm">
                                    <Link href="/crypto">Browse crypto</Link>
                                </Button>
                            </div>
                        }
                    >
                        Star any instrument in a market table or on its chart page.
                        {mode === "local" && configured && " Guest watchlists live in this browser only."}
                    </DataState>
                </Panel>
            ) : (
                <div className="grid gap-4 xl:grid-cols-12">
                    <Panel title={`${rows.length} instruments`} className="xl:col-span-5">
                        <ul className="divide-y">
                            <AnimatePresence initial={false}>
                                {rows.map((w) => {
                                    const k = keyOf(w.asset_type, w.symbol);
                                    const q = quotes.get(k);
                                    const since = q && w.added_price ? ((q.current_price - w.added_price) / w.added_price) * 100 : null;
                                    const isActive = active && keyOf(active.asset_type, active.symbol) === k;
                                    return (
                                        <motion.li
                                            key={k}
                                            layout
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{ duration: 0.18 }}
                                            className={cn("flex items-center gap-2 pl-3 pr-1", isActive && "xl:bg-primary-soft/50")}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setSelected(k)}
                                                className="hidden min-w-0 flex-1 items-center gap-3 py-2.5 text-left xl:flex"
                                                aria-pressed={isActive}
                                                aria-label={`Show ${w.symbol} chart`}
                                            >
                                                <Row w={w} q={q} since={since} />
                                            </button>
                                            <Link href={`/market/${encodeURIComponent(w.symbol)}?type=${w.asset_type}`} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 xl:hidden">
                                                <Row w={w} q={q} since={since} />
                                            </Link>
                                            <Link
                                                href={`/predictions?predict=${encodeURIComponent(w.symbol)}&type=${w.asset_type}`}
                                                className="grid size-11 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground xl:size-9"
                                                aria-label={`Run a signal on ${w.symbol}`}
                                                title="Run a signal"
                                            >
                                                <Activity className="size-4" />
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => remove.mutate({ type: w.asset_type, symbol: w.symbol })}
                                                className="grid size-11 place-items-center rounded-sm text-muted-foreground hover:bg-down-soft hover:text-down xl:size-9"
                                                aria-label={`Remove ${w.symbol}`}
                                                title="Remove"
                                            >
                                                <Trash2 className="size-4" />
                                            </button>
                                        </motion.li>
                                    );
                                })}
                            </AnimatePresence>
                        </ul>
                    </Panel>
                    {active && (
                        <Panel
                            className="hidden xl:col-span-7 xl:flex"
                            title={`${active.symbol} · ${active.name}`}
                            actions={
                                <Link href={`/market/${encodeURIComponent(active.symbol)}?type=${active.asset_type}`} className="text-xs font-medium text-primary hover:underline">
                                    Full page
                                </Link>
                            }
                        >
                            <CandleChart key={keyOf(active.asset_type, active.symbol)} symbol={active.symbol} type={active.asset_type} defaultInterval={active.asset_type === "crypto" ? "4h" : "1d"} height={380} />
                        </Panel>
                    )}
                </div>
            )}
        </div>
    );
}

function Row({ w, q, since }: { w: WatchItem; q?: Quote; since: number | null }) {
    return (
        <>
            <AssetAvatar symbol={w.symbol} image={w.image ?? q?.image} size={28} />
            <span className="min-w-0 flex-1">
                <span className="num block truncate text-[14px] font-semibold">{w.symbol}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                    {w.asset_type === "stock" ? "NSE" : "Crypto"} · added {fmtDateIST(w.created_at)}
                </span>
            </span>
            <span className="text-right">
                <PriceCell value={q?.current_price} type={w.asset_type} className="text-[13px]" />
                <span className="flex items-center justify-end gap-2 text-[11px]">
                    <Change value={q?.price_change_percentage_24h} showArrow={false} />
                    {since != null && (
                        <span className="text-faint" title="Change since you added it">
                            ({since >= 0 ? "+" : ""}
                            {since.toFixed(1)}% since)
                        </span>
                    )}
                </span>
            </span>
        </>
    );
}
