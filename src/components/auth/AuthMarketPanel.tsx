"use client";

import { useIndices, useMarketList } from "@/hooks/useMarket";
import { Change } from "@/components/terminal/Price";
import { Sparkline } from "@/components/terminal/Sparkline";
import { fmtNumber, fmtPrice } from "@/lib/format";

/** Small live board on the auth pages — real numbers instead of a stock illustration. */
export function AuthMarketPanel() {
    const idx = useIndices();
    const crypto = useMarketList("crypto");
    const coins = (crypto.data?.items ?? []).slice(0, 4);
    return (
        <div className="panel w-full max-w-md overflow-hidden shadow-float">
            <div className="flex items-center justify-between border-b px-4 py-2.5">
                <span className="label">Right now</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="size-1.5 animate-pulse-dot rounded-full bg-up" aria-hidden /> live feeds
                </span>
            </div>
            <ul className="divide-y">
                {(idx.data?.items ?? []).slice(0, 3).map((i) => (
                    <li key={i.symbol} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                        <span className="font-medium">{i.name}</span>
                        <span className="flex items-center gap-3">
                            <span className="num">{fmtNumber(i.value)}</span>
                            <Change value={i.changePercent} className="w-16 justify-end text-[12px]" showArrow={false} />
                        </span>
                    </li>
                ))}
                {coins.map((c) => (
                    <li key={c.symbol} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                        <span className="num font-medium">{c.symbol}</span>
                        <span className="flex items-center gap-3">
                            <Sparkline data={c.sparkline} width={64} height={18} />
                            <span className="num">{fmtPrice(c.current_price, "crypto")}</span>
                            <Change value={c.price_change_percentage_24h} className="w-16 justify-end text-[12px]" showArrow={false} />
                        </span>
                    </li>
                ))}
                {idx.isLoading &&
                    Array.from({ length: 5 }).map((_, i) => (
                        <li key={i} className="px-4 py-3">
                            <span className="skeleton block h-3 w-full" />
                        </li>
                    ))}
            </ul>
        </div>
    );
}
