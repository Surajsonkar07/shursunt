"use client";

import Link from "next/link";
import type { Quote } from "@/lib/market/types";
import { assetHref } from "./QuoteList";
import { fmtPct } from "@/lib/format";

/** Colour a tile by % change: deeper green/red as the move grows, capped at ±4%. */
function tileStyle(change: number): React.CSSProperties {
    const c = Math.max(-4, Math.min(4, change)) / 4;
    const mag = Math.abs(c);
    if (mag < 0.03) return { background: "var(--surface-2)", color: "var(--muted-foreground)" };
    const tone = c > 0 ? "var(--up)" : "var(--down)";
    return {
        background: `color-mix(in oklch, ${tone} ${Math.round(14 + mag * 62)}%, var(--surface))`,
        color: mag > 0.5 ? "var(--background)" : "var(--foreground)",
    };
}

/** Flex-wrap treemap: tile area follows market cap (square-root scaled so small caps stay readable). */
export function Heatmap({ items, max = 50 }: { items: Quote[]; max?: number }) {
    const rows = items
        .filter((i) => (i.market_cap ?? 0) > 0 && Number.isFinite(i.price_change_percentage_24h))
        .sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0))
        .slice(0, max);
    if (!rows.length) return null;
    const weights = rows.map((r) => Math.sqrt(r.market_cap ?? 1));
    const maxW = Math.max(...weights);
    return (
        <ul className="flex flex-wrap gap-px bg-border p-px" aria-label="Heatmap by market cap and daily change">
            {rows.map((r, i) => {
                const w = weights[i] / maxW;
                return (
                    <li
                        key={r.symbol}
                        className="flex"
                        style={{ flexGrow: Math.max(1, Math.round(w * 12)), flexBasis: `${Math.max(64, w * 220)}px`, minHeight: `${Math.max(52, w * 96)}px` }}
                    >
                        <Link
                            href={assetHref(r)}
                            title={`${r.name}: ${fmtPct(r.price_change_percentage_24h)}`}
                            className="flex w-full flex-col justify-between p-1.5 transition-[filter] duration-150 hover:brightness-110"
                            style={tileStyle(r.price_change_percentage_24h)}
                        >
                            <span className="num truncate text-[11px] font-semibold leading-tight">{r.symbol}</span>
                            <span className="num text-[11px] leading-tight opacity-90">{fmtPct(r.price_change_percentage_24h)}</span>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
