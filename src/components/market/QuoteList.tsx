"use client";

import Link from "next/link";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { Change, PriceCell } from "@/components/terminal/Price";
import { Sparkline } from "@/components/terminal/Sparkline";
import type { Quote } from "@/lib/market/types";

export function assetHref(q: Pick<Quote, "symbol" | "asset_type">) {
    return `/market/${encodeURIComponent(q.symbol)}?type=${q.asset_type}`;
}

/** Compact list of instruments: logo, symbol, name, price, change. Used in side panels. */
export function QuoteList({ items, showSpark, rank }: { items: Quote[]; showSpark?: boolean; rank?: boolean }) {
    return (
        <ul className="divide-y">
            {items.map((q, i) => (
                <li key={`${q.asset_type}-${q.symbol}`}>
                    <Link href={assetHref(q)} className="flex items-center gap-3 px-3 py-2 hover:bg-surface-2 sm:px-4">
                        {rank && <span className="num w-4 text-[11px] text-faint">{i + 1}</span>}
                        <AssetAvatar symbol={q.symbol} image={q.image} size={24} />
                        <div className="min-w-0 flex-1">
                            <div className="num truncate text-[13px] font-semibold">{q.symbol}</div>
                            <div className="truncate text-[11px] text-muted-foreground">{q.name}</div>
                        </div>
                        {showSpark && q.sparkline && <Sparkline data={q.sparkline} width={56} height={20} className="hidden sm:block" />}
                        <div className="text-right">
                            <PriceCell value={q.current_price} type={q.asset_type} className="text-[13px]" />
                            <div>
                                <Change value={q.price_change_percentage_24h} className="text-[11px]" showArrow={false} />
                            </div>
                        </div>
                    </Link>
                </li>
            ))}
        </ul>
    );
}

export function QuoteListSkeleton({ rows = 5 }: { rows?: number }) {
    return (
        <ul className="divide-y" aria-hidden>
            {Array.from({ length: rows }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                    <span className="skeleton size-6 rounded-full" />
                    <span className="flex-1 space-y-1">
                        <span className="skeleton block h-3 w-16" />
                        <span className="skeleton block h-2.5 w-28" />
                    </span>
                    <span className="skeleton h-3 w-16" />
                </li>
            ))}
        </ul>
    );
}
