"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { DataState } from "@/components/terminal/DataState";
import { Change } from "@/components/terminal/Price";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { analyzeFundConviction } from "@/lib/fundLogic";
import { fmtDateIST } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FundDetail, FundHit } from "@/lib/market/funds";

const PRESETS = ["Parag Parikh Flexi Cap", "Nifty 50 Index", "ELSS Tax Saver", "Small Cap Direct", "Liquid Fund", "Gold ETF"];

function useDebounced<T>(v: T, ms = 300) {
    const [d, setD] = useState(v);
    useEffect(() => {
        const t = setTimeout(() => setD(v), ms);
        return () => clearTimeout(t);
    }, [v, ms]);
    return d;
}

function NavChart({ series }: { series: FundDetail["series"] }) {
    const w = 640;
    const h = 180;
    if (series.length < 2) return null;
    const vals = series.map((p) => p.v);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const x = (i: number) => (i / (series.length - 1)) * w;
    const y = (v: number) => h - 8 - ((v - min) / (max - min || 1)) * (h - 16);
    const line = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
    const up = vals[vals.length - 1] >= vals[0];
    const stroke = up ? "var(--up)" : "var(--down)";
    return (
        <figure className="px-3 pt-3">
            <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full" preserveAspectRatio="none" role="img" aria-label={`NAV over two years, from ${min.toFixed(2)} to ${max.toFixed(2)}`}>
                <defs>
                    <linearGradient id="navfill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={stroke} stopOpacity="0" />
                    </linearGradient>
                </defs>
                <path d={`${line}L${w},${h}L0,${h}Z`} fill="url(#navfill)" />
                <path d={line} fill="none" stroke={stroke} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </svg>
            <figcaption className="num flex justify-between pb-2 text-[10px] text-faint">
                <span>{fmtDateIST(series[0].t)}</span>
                <span>{fmtDateIST(series[series.length - 1].t)}</span>
            </figcaption>
        </figure>
    );
}

export function FundExplorer() {
    const [query, setQuery] = useState("Parag Parikh Flexi Cap");
    const [code, setCode] = useState<number | null>(null);
    const q = useDebounced(query.trim());
    const search = useQuery({
        queryKey: ["funds", q],
        queryFn: async () => {
            const res = await fetch(`/api/funds?q=${encodeURIComponent(q)}`);
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            return json.items as FundHit[];
        },
        enabled: q.length >= 3,
        staleTime: 3600_000,
    });
    // Prefer direct growth plans — they are what most people compare.
    const hits = useMemo(
        () => [...(search.data ?? [])].sort((a, b) => Number(/direct.*growth/i.test(b.name)) - Number(/direct.*growth/i.test(a.name))),
        [search.data],
    );
    const active = code ?? hits[0]?.code ?? null;
    const fund = useQuery({
        queryKey: ["fund", active],
        queryFn: async () => {
            const res = await fetch(`/api/funds/${active}`);
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            return json as FundDetail;
        },
        enabled: active != null,
        staleTime: 3600_000,
    });
    const f = fund.data;
    const score = f
        ? analyzeFundConviction({ id: String(f.code), name: f.name, category: f.category, nav: f.nav, return_1y: f.returns.y1 ?? 0, return_3y: f.returns.y3 ?? undefined })
        : null;

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Markets"
                title="Mutual funds"
                description="Search every AMFI-registered scheme. Returns, volatility and drawdown are computed from the official daily NAV history (via mfapi.in), not copied from a fact sheet."
            />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <Panel title="Find a scheme" className="xl:col-span-4">
                    <div className="space-y-2 border-b p-3">
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                            <input
                                value={query}
                                onChange={(e) => {
                                    setQuery(e.target.value);
                                    setCode(null);
                                }}
                                placeholder="Fund name, AMC or category"
                                aria-label="Search mutual funds"
                                className="h-10 w-full rounded-sm border border-input bg-surface pl-9 pr-3 text-sm focus-visible:border-primary focus-visible:outline-none"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {PRESETS.map((p) => (
                                <button
                                    key={p}
                                    type="button"
                                    onClick={() => {
                                        setQuery(p);
                                        setCode(null);
                                    }}
                                    className={cn("h-7 rounded-sm border px-2 text-[11px] font-medium", query === p ? "border-primary bg-primary-soft" : "text-muted-foreground hover:text-foreground")}
                                >
                                    {p}
                                </button>
                            ))}
                        </div>
                    </div>
                    {q.length < 3 ? (
                        <DataState compact title="Type at least three characters" />
                    ) : search.isLoading ? (
                        <div className="space-y-2 p-3">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <Skeleton key={i} className="h-8 w-full" />
                            ))}
                        </div>
                    ) : search.isError ? (
                        <DataState kind="offline" title="Fund search unavailable">
                            {(search.error as Error).message}. mfapi.in may be down; try again shortly.
                        </DataState>
                    ) : hits.length === 0 ? (
                        <DataState compact title="No schemes match" />
                    ) : (
                        <ul className="max-h-[480px] divide-y overflow-y-auto">
                            {hits.map((h) => (
                                <li key={h.code}>
                                    <button
                                        type="button"
                                        onClick={() => setCode(h.code)}
                                        aria-pressed={active === h.code}
                                        className={cn("w-full px-3 py-2 text-left text-[13px] hover:bg-surface-2", active === h.code && "bg-primary-soft/60")}
                                    >
                                        {h.name}
                                        <span className="num block text-[10px] text-faint">#{h.code}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <div className="space-y-4 xl:col-span-8">
                    {fund.isLoading || (active && !f && !fund.isError) ? (
                        <Skeleton className="h-80 w-full" />
                    ) : fund.isError ? (
                        <Panel>
                            <DataState kind="error" title="Could not load this scheme">{(fund.error as Error).message}</DataState>
                        </Panel>
                    ) : f ? (
                        <>
                            <Panel title={f.name} subtitle={`${f.house} · ${f.category}`}>
                                <div className="grid grid-cols-2 divide-x divide-y border-b sm:grid-cols-4 sm:divide-y-0 [&>div]:border-border">
                                    <div className="px-3 py-2.5">
                                        <div className="label">NAV</div>
                                        <div className="num mt-0.5 text-lg font-semibold">₹{f.nav.toFixed(2)}</div>
                                        <div className="num text-[11px] text-muted-foreground">{fmtDateIST(f.navDate)}</div>
                                    </div>
                                    <div className="px-3 py-2.5">
                                        <div className="label">1 year</div>
                                        <div className="mt-0.5 text-lg font-semibold"><Change value={f.returns.y1} /></div>
                                    </div>
                                    <div className="px-3 py-2.5">
                                        <div className="label">3 yr CAGR</div>
                                        <div className="mt-0.5 text-lg font-semibold"><Change value={f.returns.y3} /></div>
                                    </div>
                                    <div className="px-3 py-2.5">
                                        <div className="label">5 yr CAGR</div>
                                        <div className="mt-0.5 text-lg font-semibold"><Change value={f.returns.y5} /></div>
                                    </div>
                                </div>
                                <NavChart series={f.series} />
                            </Panel>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <Panel title="Risk">
                                    <dl className="divide-y text-[13px]">
                                        {[
                                            ["1-month return", <Change key="m1" value={f.returns.m1} />],
                                            ["6-month return", <Change key="m6" value={f.returns.m6} />],
                                            ["Volatility (1y, annualised)", <span key="v" className="num">{f.volatility1y != null ? `${f.volatility1y.toFixed(1)}%` : "—"}</span>],
                                            ["Max drawdown (3y)", <span key="d" className="num text-down">{f.maxDrawdown3y != null ? `${f.maxDrawdown3y.toFixed(1)}%` : "—"}</span>],
                                        ].map(([k, v]) => (
                                            <div key={k as string} className="flex items-center justify-between px-3 py-2.5 sm:px-4">
                                                <dt className="text-muted-foreground">{k}</dt>
                                                <dd>{v}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </Panel>
                                {score && (
                                    <Panel title="Return-stability score" subtitle="Simple heuristic on 1-year return and category risk">
                                        <div className="space-y-2 p-3 sm:p-4">
                                            <div className="flex items-center gap-3">
                                                <span className="num text-3xl font-semibold">{score.probability}</span>
                                                <Badge tone={score.probability > 70 ? "up" : "neutral"}>{score.rating.replace("-", " ").toLowerCase()}</Badge>
                                            </div>
                                            <div className="h-1.5 rounded-full bg-surface-3">
                                                <div className="h-full rounded-full bg-primary" style={{ width: `${score.probability}%` }} />
                                            </div>
                                            <p className="text-[12px] text-muted-foreground">
                                                Rewards strong 1-year returns and penalises small-cap volatility. Use it to sort a shortlist, not to pick a fund — check costs, mandate and drawdown too.
                                            </p>
                                        </div>
                                    </Panel>
                                )}
                            </div>
                        </>
                    ) : (
                        <Panel>
                            <DataState title="Pick a scheme to see its NAV history" />
                        </Panel>
                    )}
                </div>
            </div>
        </div>
    );
}
