"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { Change, ChangePill, PriceCell } from "@/components/terminal/Price";
import { Sparkline } from "@/components/terminal/Sparkline";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchToggle } from "./WatchButton";
import { useWatchlist } from "@/hooks/useWatchlist";
import { assetHref } from "./QuoteList";
import { fmtCompact, fmtPrice } from "@/lib/format";
import type { Quote } from "@/lib/market/types";
import { cn } from "@/lib/utils";

type SortKey = "rank" | "symbol" | "price" | "change" | "cap" | "volume" | "range";
type Preset = "all" | "gainers" | "losers" | "active";

const PRESETS: { value: Preset; label: string }[] = [
    { value: "all", label: "All" },
    { value: "gainers", label: "Gainers" },
    { value: "losers", label: "Losers" },
    { value: "active", label: "Most active" },
];

function rangePos(q: Quote) {
    if (!q.high_24h || !q.low_24h || q.high_24h <= q.low_24h) return null;
    return Math.max(0, Math.min(1, (q.current_price - q.low_24h) / (q.high_24h - q.low_24h)));
}

export function MarketTable({
    items,
    loading,
    pageSize = 30,
    showSpark,
    caption,
}: {
    items: Quote[];
    loading?: boolean;
    pageSize?: number;
    showSpark?: boolean;
    caption: string;
}) {
    const router = useRouter();
    const { has, toggle } = useWatchlist();
    const [query, setQuery] = useState("");
    const [preset, setPreset] = useState<Preset>("all");
    const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "cap", dir: -1 });
    const [page, setPage] = useState(0);

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        let list = items.filter((i) => Number.isFinite(i.current_price) && i.current_price > 0);
        if (q) list = list.filter((i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q));
        if (preset === "gainers") list = list.filter((i) => i.price_change_percentage_24h > 0);
        if (preset === "losers") list = list.filter((i) => i.price_change_percentage_24h < 0);
        const key: SortKey = preset === "gainers" || preset === "losers" ? "change" : preset === "active" ? "volume" : sort.key;
        const dir = preset === "losers" ? 1 : preset === "gainers" || preset === "active" ? -1 : sort.dir;
        const val = (i: Quote): number | string => {
            switch (key) {
                case "symbol":
                    return i.symbol;
                case "price":
                    return i.current_price;
                case "change":
                    return i.price_change_percentage_24h;
                case "volume":
                    return (i.volume ?? 0) * (i.asset_type === "stock" ? i.current_price : 1);
                case "range":
                    return rangePos(i) ?? -1;
                case "rank":
                    return -(i.market_cap_rank ?? 9999);
                default:
                    return i.market_cap ?? 0;
            }
        };
        return [...list].sort((a, b) => {
            const va = val(a);
            const vb = val(b);
            return (typeof va === "string" ? va.localeCompare(String(vb)) : va - (vb as number)) * dir;
        });
    }, [items, query, preset, sort]);

    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const current = Math.min(page, pages - 1);
    const visible = rows.slice(current * pageSize, current * pageSize + pageSize);

    const th = (key: SortKey, label: string, align: "left" | "right" = "right", extra?: string) => {
        const active = sort.key === key && preset === "all";
        return (
            <th scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", align === "right" && "text-right", extra)}>
                <button
                    type="button"
                    onClick={() => {
                        setPreset("all");
                        setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : key === "symbol" ? 1 : -1 }));
                    }}
                    className={cn("label inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}
                >
                    {label}
                    {active && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                </button>
            </th>
        );
    };

    return (
        <div className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
                <div className="relative min-w-0 basis-full sm:max-w-64 sm:flex-1 sm:basis-auto">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
                    <input
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setPage(0);
                        }}
                        placeholder="Filter by symbol or name"
                        aria-label={`Filter ${caption}`}
                        className="h-8 w-full rounded-sm border border-input bg-surface pl-8 pr-2 text-xs focus-visible:border-primary focus-visible:outline-none"
                    />
                </div>
                <div className="no-scrollbar flex gap-1 overflow-x-auto" role="group" aria-label="Quick filters">
                    {PRESETS.map((p) => (
                        <button
                            key={p.value}
                            type="button"
                            aria-pressed={preset === p.value}
                            onClick={() => {
                                setPreset(p.value);
                                setPage(0);
                            }}
                            className={cn(
                                "h-8 shrink-0 rounded-sm border px-2.5 text-xs font-medium transition-colors",
                                preset === p.value ? "border-primary bg-primary-soft text-foreground" : "text-muted-foreground hover:text-foreground",
                            )}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>
                <span className="num ml-auto text-[11px] text-muted-foreground" aria-live="polite">
                    {rows.length} instrument{rows.length === 1 ? "" : "s"}
                </span>
            </div>

            {loading ? (
                <div className="space-y-1.5 p-3">
                    {Array.from({ length: 10 }).map((_, i) => (
                        <Skeleton key={i} className="h-9 w-full" />
                    ))}
                </div>
            ) : (
                <>
                    <div className="relative hidden overflow-x-auto md:block">
                        <table className="w-full text-[13px]">
                            <caption className="sr-only">{caption}</caption>
                            <thead className="bg-surface-2 text-left">
                                <tr>
                                    {th("rank", "#", "left", "w-10")}
                                    {th("symbol", "Instrument", "left")}
                                    {th("price", "Price")}
                                    {th("change", "24h")}
                                    {showSpark && (
                                        <th scope="col" className="label px-3 py-2 text-right font-medium">
                                            7d
                                        </th>
                                    )}
                                    {th("range", "Day range", "left", "hidden lg:table-cell")}
                                    {th("cap", "Market cap")}
                                    {th("volume", "Volume", "right", "hidden xl:table-cell")}
                                    <th scope="col" className="w-10 px-2">
                                        <span className="sr-only">Watch</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {visible.map((q, i) => {
                                    const pos = rangePos(q);
                                    return (
                                        <tr key={`${q.asset_type}-${q.symbol}`} className="cursor-pointer hover:bg-surface-2/70" onClick={() => router.push(assetHref(q))}>
                                            <td className="num px-3 py-2 text-[11px] text-faint">{current * pageSize + i + 1}</td>
                                            <td className="px-3 py-2">
                                                <Link href={assetHref(q)} className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
                                                    <AssetAvatar symbol={q.symbol} image={q.image} size={24} />
                                                    <span className="min-w-0">
                                                        <span className="num block font-semibold">{q.symbol}</span>
                                                        <span className="block max-w-[220px] truncate text-[11px] text-muted-foreground">{q.name}</span>
                                                    </span>
                                                    {!q.live && q.asset_type === "stock" && (
                                                        <span className="text-[10px] text-faint" title="From the Supabase cache, not refreshed this minute">
                                                            cached
                                                        </span>
                                                    )}
                                                </Link>
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                                <PriceCell value={q.current_price} type={q.asset_type} />
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                                <ChangePill value={q.price_change_percentage_24h} />
                                            </td>
                                            {showSpark && (
                                                <td className="px-3 py-2">
                                                    <Sparkline data={q.sparkline} width={80} height={24} className="ml-auto" />
                                                </td>
                                            )}
                                            <td className="hidden px-3 py-2 lg:table-cell">
                                                {pos == null ? (
                                                    <span className="text-faint">—</span>
                                                ) : (
                                                    <div className="w-28" title={`${fmtPrice(q.low_24h, q.asset_type)} – ${fmtPrice(q.high_24h, q.asset_type)}`}>
                                                        <div className="relative h-1 rounded-full bg-surface-3">
                                                            <span className="absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 rounded bg-foreground" style={{ left: `${pos * 100}%` }} />
                                                        </div>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="num px-3 py-2 text-right text-muted-foreground">{fmtCompact(q.market_cap, q.asset_type)}</td>
                                            <td className="num hidden px-3 py-2 text-right text-muted-foreground xl:table-cell">{fmtCompact(q.volume, "crypto")}</td>
                                            <td className="px-2 py-1 text-right" onClick={(e) => e.stopPropagation()}>
                                                <WatchToggle quote={q} on={has(q.asset_type, q.symbol)} onToggle={toggle} />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <ul className="divide-y md:hidden">
                        {visible.map((q) => (
                            <li key={`${q.asset_type}-${q.symbol}`} className="flex items-center gap-2 pl-3 pr-1">
                                <Link href={assetHref(q)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5">
                                    <AssetAvatar symbol={q.symbol} image={q.image} size={28} />
                                    <div className="min-w-0 flex-1">
                                        <div className="num truncate text-[14px] font-semibold">{q.symbol}</div>
                                        <div className="truncate text-[11px] text-muted-foreground">
                                            {q.name} · {fmtCompact(q.market_cap, q.asset_type)}
                                        </div>
                                    </div>
                                    {showSpark && <Sparkline data={q.sparkline} width={48} height={20} />}
                                    <div className="text-right">
                                        <PriceCell value={q.current_price} type={q.asset_type} className="text-[13px]" />
                                        <div>
                                            <Change value={q.price_change_percentage_24h} className="text-[11px]" showArrow={false} />
                                        </div>
                                    </div>
                                </Link>
                                <WatchToggle quote={q} on={has(q.asset_type, q.symbol)} onToggle={toggle} className="size-11" />
                            </li>
                        ))}
                    </ul>

                    {rows.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">No instruments match this filter.</p>}

                    {pages > 1 && (
                        <div className="flex items-center justify-between border-t px-3 py-2 text-xs">
                            <span className="num text-muted-foreground">
                                {current * pageSize + 1}–{Math.min(rows.length, (current + 1) * pageSize)} of {rows.length}
                            </span>
                            <div className="flex items-center gap-1">
                                <button type="button" onClick={() => setPage(Math.max(0, current - 1))} disabled={current === 0} className="grid size-9 place-items-center rounded-sm border disabled:opacity-40" aria-label="Previous page">
                                    <ChevronLeft className="size-4" />
                                </button>
                                <span className="num px-2">
                                    {current + 1} / {pages}
                                </span>
                                <button type="button" onClick={() => setPage(Math.min(pages - 1, current + 1))} disabled={current >= pages - 1} className="grid size-9 place-items-center rounded-sm border disabled:opacity-40" aria-label="Next page">
                                    <ChevronRight className="size-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
