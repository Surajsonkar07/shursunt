"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { DataState, RetryButton } from "./DataState";
import type { AssetType, CandleSet } from "@/lib/market/types";
import type { PriceLevel } from "./CandleChartImpl";

/** Kept in sync with EMA_TOKEN in CandleChartImpl (not imported, so the chart library stays lazy-loaded). */
const EMA_TOKEN: Record<number, string> = { 9: "--primary", 21: "--accent", 50: "--muted-foreground", 200: "--foreground" };
import { Change } from "./Price";

export type { PriceLevel };

const Impl = dynamic(() => import("./CandleChartImpl"), {
    ssr: false,
    loading: () => <Skeleton className="h-full w-full" />,
});

const INTERVALS = [
    { value: "5m", label: "5m" },
    { value: "15m", label: "15m" },
    { value: "30m", label: "30m" },
    { value: "1h", label: "1H" },
    { value: "4h", label: "4H" },
    { value: "1d", label: "1D" },
    { value: "1w", label: "1W" },
] as const;
type Interval = (typeof INTERVALS)[number]["value"];

export async function fetchCandles(symbol: string, type: AssetType, interval: string): Promise<CandleSet> {
    const res = await fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&type=${type}&interval=${interval}`);
    const json = (await res.json()) as CandleSet & { error?: string };
    if (!res.ok && !json.candles?.length) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
}

export function CandleChart({
    symbol,
    type,
    defaultInterval = "1d",
    height = 360,
    mobileHeight = 280,
    levels,
    onIntervalChange,
    emas,
}: {
    symbol: string;
    type: AssetType;
    defaultInterval?: Interval;
    height?: number;
    mobileHeight?: number;
    levels?: PriceLevel[];
    onIntervalChange?: (i: Interval) => void;
    /** EMA periods offered as overlays (toggle in the toolbar), e.g. [9, 21, 50, 200] */
    emas?: number[];
}) {
    const [showEmas, setShowEmas] = useState(true);
    const [interval, setInterval] = useState<Interval>(defaultInterval);
    const { resolvedTheme } = useTheme();
    const q = useQuery({
        queryKey: ["candles", symbol, type, interval],
        queryFn: () => fetchCandles(symbol, type, interval),
        staleTime: interval === "5m" || interval === "15m" || interval === "30m" ? 15_000 : 30_000,
        refetchInterval: interval === "5m" || interval === "15m" || interval === "30m" ? 25_000 : interval === "1h" ? 45_000 : false,
        retry: 1,
    });
    const candles = q.data?.candles ?? [];
    const last = candles.at(-1);
    const first = candles[0];
    const rangeChange = last && first ? ((last.close - first.open) / first.open) * 100 : null;
    const decimals = last ? (last.close >= 100 ? 2 : last.close >= 1 ? 3 : last.close >= 0.01 ? 5 : 8) : 2;
    // Same height on server and first client render (no hydration mismatch); phones shrink after mount.
    const [h, setH] = useState(height);
    useEffect(() => {
        const mq = window.matchMedia("(max-width: 639px)");
        const apply = () => setH(mq.matches ? mobileHeight : height);
        // Syncing with an external source (the viewport) on mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        apply();
        mq.addEventListener("change", apply);
        return () => mq.removeEventListener("change", apply);
    }, [height, mobileHeight]);

    return (
        <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
                <Segmented
                    label="Chart interval"
                    size="xs"
                    value={interval}
                    options={INTERVALS}
                    onChange={(v) => {
                        setInterval(v);
                        onIntervalChange?.(v);
                    }}
                />
                {emas && emas.length > 0 && (
                    <button
                        type="button"
                        aria-pressed={showEmas}
                        onClick={() => setShowEmas((v) => !v)}
                        className={`inline-flex h-6 items-center gap-2 rounded-sm border px-2 text-[11px] font-medium ${showEmas ? "border-border-strong text-foreground" : "text-muted-foreground"}`}
                        title="Show or hide the moving averages"
                    >
                        EMA
                        {showEmas &&
                            emas.map((p) => (
                                <span key={p} className="num inline-flex items-center gap-1">
                                    <span aria-hidden className="h-0.5 w-3 rounded" style={{ background: `var(${EMA_TOKEN[p] ?? "--muted-foreground"})` }} />
                                    {p}
                                </span>
                            ))}
                    </button>
                )}
                <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    {rangeChange != null && (
                        <span className="flex items-center gap-1">
                            Range <Change value={rangeChange} className="text-[11px]" />
                        </span>
                    )}
                    {q.data?.source && q.data.source !== "none" && <span>{q.data.source}</span>}
                    {q.isFetching && !q.isLoading && <span className="animate-pulse-dot">updating</span>}
                </div>
            </div>
            <div className="relative min-w-0 overflow-hidden px-1 pt-2 [touch-action:pan-y]" style={{ height: h + 8 }}>
                {q.isLoading ? (
                    <Skeleton className="h-full w-full" />
                ) : q.isError || !candles.length ? (
                    <DataState
                        kind="offline"
                        title="No price history for this interval"
                        action={<RetryButton onClick={() => q.refetch()} />}
                    >
                        {type === "crypto"
                            ? "Binance and Yahoo Finance did not return candles for this pair. Try a daily interval, or check that the symbol trades against USDT."
                            : "Yahoo Finance did not return NSE/BSE candles for this symbol. Intraday data is only kept for ~60 days; try 1D."}
                    </DataState>
                ) : (
                    <Impl candles={candles} height={h} levels={levels} themeKey={resolvedTheme ?? "dark"} decimals={decimals} emas={showEmas ? emas : undefined} />
                )}
            </div>
        </div>
    );
}
