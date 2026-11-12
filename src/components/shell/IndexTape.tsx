"use client";

import Link from "next/link";
import { useIndices, useMarketList } from "@/hooks/useMarket";
import { Change } from "@/components/terminal/Price";
import { fmtNumber, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Horizontal strip of benchmark indices + the two largest coins. Scrolls on small screens. */
export function IndexTape({ className }: { className?: string }) {
    const idx = useIndices();
    const crypto = useMarketList("crypto");
    const coins = (crypto.data?.items ?? []).filter((c) => c.symbol === "BTC" || c.symbol === "ETH");
    const sample = idx.data && !idx.data.live;

    return (
        <div className={cn("no-scrollbar flex min-w-0 items-center gap-0 overflow-x-auto", className)} aria-label="Market indices">
            {idx.isLoading &&
                Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex shrink-0 items-center gap-2 border-r px-3 py-1">
                        <span className="skeleton h-3 w-14" />
                        <span className="skeleton h-3 w-16" />
                    </div>
                ))}
            {(idx.data?.items ?? []).map((i) => (
                <Link
                    key={i.symbol}
                    href={`/market/${encodeURIComponent(i.symbol)}?type=stock`}
                    className="flex shrink-0 items-baseline gap-2 border-r px-3 py-1 text-xs hover:bg-surface-2"
                    title={sample ? "Sample value — Yahoo Finance unreachable" : `${i.name} · Yahoo Finance`}
                >
                    <span className="font-medium text-muted-foreground">{i.name}</span>
                    <span className={cn("num font-medium", sample && "text-warn")}>{fmtNumber(i.value)}</span>
                    <Change value={i.changePercent} className="text-[11px]" showArrow={false} />
                </Link>
            ))}
            {coins.map((c) => (
                <Link
                    key={c.symbol}
                    href={`/market/${c.symbol}?type=crypto`}
                    className="flex shrink-0 items-baseline gap-2 border-r px-3 py-1 text-xs hover:bg-surface-2"
                >
                    <span className="font-medium text-muted-foreground">{c.symbol}</span>
                    <span className="num font-medium">{fmtPrice(c.current_price, "crypto")}</span>
                    <Change value={c.price_change_percentage_24h} className="text-[11px]" showArrow={false} />
                </Link>
            ))}
        </div>
    );
}
