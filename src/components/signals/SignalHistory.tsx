"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, RotateCw, Search } from "lucide-react";
import { motion } from "motion/react";
import { Panel } from "@/components/terminal/Panel";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { DataState } from "@/components/terminal/DataState";
import { Change } from "@/components/terminal/Price";
import { SideBadge } from "./SignalReport";
import { istToday, useRunSignal, useSignalHistory } from "@/hooks/useSignals";
import { useAuth } from "@/context/AuthContext";
import { fmtPrice, fmtTimeIST } from "@/lib/format";
import type { AssetType } from "@/lib/market/types";
import type { SignalRow } from "@/lib/market/signal";
import { cn } from "@/lib/utils";

function shiftDate(d: string, days: number) {
    const t = new Date(`${d}T12:00:00+05:30`).getTime() + days * 86_400_000;
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

function dayLabel(d: string) {
    return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${d}T12:00:00+05:30`));
}

export function SignalHistory({ initialType = "stock" }: { initialType?: AssetType }) {
    const today = useMemo(() => istToday(), []);
    const [type, setType] = useState<AssetType>(initialType);
    const [date, setDate] = useState(today);
    const [filter, setFilter] = useState("");
    const { user, configured } = useAuth();
    const q = useSignalHistory(type, date);
    const run = useRunSignal();

    const rows = (q.data?.rows ?? []).filter((r) => !filter || r.symbol.toLowerCase().includes(filter.toLowerCase()));
    const counts = rows.reduce((acc, r) => ({ ...acc, [r.signal]: (acc[r.signal] ?? 0) + 1 }), {} as Record<string, number>);

    const rerun = (r: SignalRow) => run.mutate({ symbol: r.symbol, type: r.type, timeframe: r.timeframe || "4h" });

    return (
        <Panel
            id="signal-history"
            title="Signal log"
            subtitle={user ? "Your saved runs and shared system signals, by IST day" : "Runs from this browser, by IST day"}
            actions={
                <Segmented
                    label="Asset type"
                    size="xs"
                    value={type}
                    options={[
                        { value: "stock", label: "NSE" },
                        { value: "crypto", label: "Crypto" },
                    ]}
                    onChange={setType}
                />
            }
        >
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
                <div className="flex items-center rounded-sm border bg-surface">
                    <button type="button" className="grid size-8 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">
                        <ChevronLeft className="size-4" />
                    </button>
                    <label className="relative px-2 text-xs font-medium">
                        <span className="num">{date === today ? `Today · ${dayLabel(date)}` : dayLabel(date)}</span>
                        <input
                            type="date"
                            value={date}
                            max={today}
                            onChange={(e) => e.target.value && setDate(e.target.value)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                            aria-label="Pick a day"
                        />
                    </label>
                    <button
                        type="button"
                        className="grid size-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                        onClick={() => setDate(shiftDate(date, 1))}
                        disabled={date >= today}
                        aria-label="Next day"
                    >
                        <ChevronRight className="size-4" />
                    </button>
                </div>
                <div className="relative min-w-0 flex-1 sm:max-w-56">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
                    <input
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder="Filter symbol"
                        aria-label="Filter signals by symbol"
                        className="h-8 w-full rounded-sm border border-input bg-surface pl-8 pr-2 text-xs focus-visible:border-primary focus-visible:outline-none"
                    />
                </div>
                <div className="ml-auto flex items-center gap-1.5">
                    <Badge tone="up" mono>{counts.BUY ?? 0} buy</Badge>
                    <Badge tone="down" mono>{counts.SELL ?? 0} sell</Badge>
                    <Badge mono>{counts.HOLD ?? 0} hold</Badge>
                </div>
            </div>

            {q.data?.dbError && (
                <p className="border-b bg-warn-soft px-3 py-1.5 text-[12px]">Saved history unavailable ({q.data.dbError}). Showing runs from this browser.</p>
            )}

            {q.isLoading ? (
                <div className="space-y-2 p-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                    ))}
                </div>
            ) : rows.length === 0 ? (
                <DataState title={`No signals logged for ${date === today ? "today" : dayLabel(date)}`}>
                    Run an analysis above and it appears here.{" "}
                    {!user && configured && (
                        <>
                            <Link href="/login" className="font-medium text-primary hover:underline">
                                Sign in
                            </Link>{" "}
                            to keep a history across devices.
                        </>
                    )}
                </DataState>
            ) : (
                <>
                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-[13px]">
                            <thead className="bg-surface-2 text-left">
                                <tr className="[&>th]:label [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                                    <th scope="col">Symbol</th>
                                    <th scope="col">Call</th>
                                    <th scope="col">Conf.</th>
                                    <th scope="col" className="text-right">Price</th>
                                    <th scope="col" className="text-right">Target</th>
                                    <th scope="col" className="text-right">Δ</th>
                                    <th scope="col" className="text-right">Invalidation</th>
                                    <th scope="col">Horizon</th>
                                    <th scope="col">Time (IST)</th>
                                    <th scope="col">Outcome</th>
                                    <th scope="col"><span className="sr-only">Actions</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rows.map((r, i) => (
                                    <motion.tr
                                        key={r.id}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: Math.min(i, 15) * 0.02 }}
                                        className="hover:bg-surface-2/60"
                                    >
                                        <td className="px-3 py-2">
                                            <Link href={`/market/${encodeURIComponent(r.symbol)}?type=${r.type}`} className="num font-semibold hover:text-primary">
                                                {r.symbol}
                                            </Link>
                                            {r.source === "session" && <span className="ml-1.5 text-[10px] text-faint">this browser</span>}
                                        </td>
                                        <td className="px-3 py-2"><SideBadge side={r.signal} size="sm" /></td>
                                        <td className="num px-3 py-2">{Math.round(r.confidence)}%</td>
                                        <td className="num px-3 py-2 text-right">{fmtPrice(r.current_price, r.type)}</td>
                                        <td className="num px-3 py-2 text-right">{fmtPrice(r.predicted_price, r.type)}</td>
                                        <td className="px-3 py-2 text-right"><Change value={r.change_pct} showArrow={false} /></td>
                                        <td className="num px-3 py-2 text-right text-muted-foreground">{r.signal === "HOLD" || !r.stop_loss ? "—" : fmtPrice(r.stop_loss, r.type)}</td>
                                        <td className="num px-3 py-2">{r.timeframe}</td>
                                        <td className="num px-3 py-2 text-muted-foreground">{fmtTimeIST(r.created_at)}</td>
                                        <td className="px-3 py-2">
                                            {r.outcome ? <Badge tone={r.outcome === "WIN" ? "up" : r.outcome === "LOSS" ? "down" : "neutral"}>{r.outcome}</Badge> : <span className="text-faint">open</span>}
                                        </td>
                                        <td className="px-3 py-2 text-right">
                                            <button
                                                type="button"
                                                onClick={() => rerun(r)}
                                                disabled={run.isPending}
                                                className="inline-flex h-7 items-center gap-1 rounded-sm px-2 text-[11px] text-muted-foreground hover:bg-surface-3 hover:text-foreground disabled:opacity-40"
                                                title="Run again with current data"
                                            >
                                                <RotateCw className={cn("size-3.5", run.isPending && run.variables?.symbol === r.symbol && "animate-spin")} />
                                                Re-run
                                            </button>
                                        </td>
                                    </motion.tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {/* Mobile rows */}
                    <ul className="divide-y md:hidden">
                        {rows.map((r) => (
                            <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                                <SideBadge side={r.signal} size="sm" />
                                <div className="min-w-0 flex-1">
                                    <Link href={`/market/${encodeURIComponent(r.symbol)}?type=${r.type}`} className="num block truncate text-[13px] font-semibold">
                                        {r.symbol}
                                    </Link>
                                    <div className="num text-[11px] text-muted-foreground">
                                        {r.timeframe} · {Math.round(r.confidence)}% · {fmtTimeIST(r.created_at)}
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="num text-[13px]">{fmtPrice(r.predicted_price, r.type)}</div>
                                    <Change value={r.change_pct} className="text-[11px]" showArrow={false} />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => rerun(r)}
                                    disabled={run.isPending}
                                    className="grid size-11 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2"
                                    aria-label={`Re-run ${r.symbol}`}
                                >
                                    <RotateCw className={cn("size-4", run.isPending && run.variables?.symbol === r.symbol && "animate-spin")} />
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Panel>
    );
}
