"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { m } from "motion/react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataState, RetryButton } from "@/components/terminal/DataState";
import { fmtAgo } from "@/lib/format";
import type { AdvisorResponse, TopPickItem } from "@/app/api/top-picks/route";

type Filter = "ALL" | TopPickItem["assetType"];

function Pick({ p, i }: { p: TopPickItem; i: number }) {
    const href =
        p.assetType === "IPO" ? "/ipo" : `/market/${encodeURIComponent(p.symbol)}?type=${p.assetType === "CRYPTO" ? "crypto" : "stock"}`;
    return (
        <m.article
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.03, duration: 0.2 }}
            className="panel flex min-w-0 flex-col"
        >
            <header className="flex items-start gap-3 border-b px-4 py-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-sm bg-surface-2 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="min-w-0 max-w-full truncate font-sans text-[15px] font-semibold tracking-normal">{p.name}</h3>
                        <Badge tone={p.assetType === "CRYPTO" ? "accent" : p.assetType === "IPO" ? "primary" : "neutral"}>{p.assetType}</Badge>
                    </div>
                    <div className="num text-[11px] text-muted-foreground">
                        {p.symbol} · {p.currentPrice} · {p.timeHorizon.toLowerCase()}
                    </div>
                </div>
                <div className="shrink-0 text-right">
                    <div className="num text-[13px] font-semibold text-primary">{p.expectedGain}</div>
                    <div className="text-[10px] uppercase tracking-wide text-faint">{p.riskRating.toLowerCase()}</div>
                </div>
            </header>
            <div className="flex-1 space-y-3 px-4 py-3">
                <p className="text-[13px] leading-relaxed">{p.rationale}</p>
                {p.keyMetrics.length > 0 && (
                    <dl className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
                        {p.keyMetrics.map((m) => (
                            <div key={m.label} className="min-w-0 rounded-sm bg-surface-2 px-2 py-1.5">
                                <dt className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">{m.label}</dt>
                                <dd className="num truncate text-[12px] font-medium">{m.value}</dd>
                            </div>
                        ))}
                    </dl>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {p.catalysts.length > 0 && (
                        <div>
                            <div className="label mb-1 text-up">Supports</div>
                            <ul className="space-y-0.5 text-[12px] text-muted-foreground">
                                {p.catalysts.map((c) => (
                                    <li key={c}>+ {c}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {p.risks.length > 0 && (
                        <div>
                            <div className="label mb-1 text-down">Risks</div>
                            <ul className="space-y-0.5 text-[12px] text-muted-foreground">
                                {p.risks.map((c) => (
                                    <li key={c}>– {c}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>
            <footer className="flex items-center justify-between border-t px-4 py-2">
                {p.badge ? <span className="text-[11px] text-faint">{p.badge}</span> : <span />}
                <Link href={href} className="text-[12px] font-medium text-primary hover:underline">
                    {p.assetType === "IPO" ? "IPO desk" : "Chart & signal"} →
                </Link>
            </footer>
        </m.article>
    );
}

export function PicksBoard() {
    const qc = useQueryClient();
    const [filter, setFilter] = useState<Filter>("ALL");
    const [refreshing, setRefreshing] = useState(false);
    const q = useQuery({
        queryKey: ["top-picks"],
        queryFn: async () => {
            const res = await fetch("/api/top-picks");
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return (await res.json()) as AdvisorResponse;
        },
        staleTime: 10 * 60_000,
    });
    const refresh = async () => {
        setRefreshing(true);
        try {
            const res = await fetch("/api/top-picks?refresh=true");
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            qc.setQueryData(["top-picks"], json);
            toast.success("Picks refreshed from live data");
        } catch (e) {
            toast.error("Refresh failed", { description: (e as Error).message });
        } finally {
            setRefreshing(false);
        }
    };
    const data = q.data;
    const picks = (data?.picks ?? []).filter((p) => filter === "ALL" || p.assetType === filter);

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Research"
                title="AI picks"
                description="A shortlist of ten instruments worth a closer look, written from the live NSE, crypto and IPO feeds. It is a research starting point — every pick links to its chart and signal."
                actions={
                    <Button size="sm" onClick={refresh} disabled={refreshing || q.isLoading}>
                        <RefreshCw className={refreshing ? "animate-spin" : undefined} aria-hidden /> Refresh
                    </Button>
                }
                meta={
                    data && (
                        <>
                            <Badge tone={data.mode === "ai" ? "accent" : "warn"}>
                                <Sparkles className="size-3" aria-hidden /> {data.mode === "ai" ? data.activeModel : "Rule-based screen"}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">generated {fmtAgo(data.timestamp)}</span>
                        </>
                    )
                }
            />

            {data?.note && <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[12px]">{data.note}</p>}

            {data?.investmentSummary && (
                <Panel bodyClassName="px-4 py-3">
                    <p className="max-w-3xl font-display text-[17px] leading-snug">{data.investmentSummary}</p>
                </Panel>
            )}

            <Segmented
                label="Asset class"
                value={filter}
                options={[
                    { value: "ALL", label: "All", count: data?.picks.length },
                    { value: "STOCK", label: "Stocks", count: data?.picks.filter((p) => p.assetType === "STOCK").length },
                    { value: "CRYPTO", label: "Crypto", count: data?.picks.filter((p) => p.assetType === "CRYPTO").length },
                    { value: "IPO", label: "IPOs", count: data?.picks.filter((p) => p.assetType === "IPO").length },
                ]}
                onChange={setFilter}
            />

            {q.isLoading ? (
                <>
                <p className="text-[13px] text-muted-foreground" role="status">
                    Asking the language model to read today&apos;s live data. This can take up to a minute; a rule-based screen appears if it does not answer.
                </p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-64 w-full" />
                    ))}
                </div>
                </>
            ) : q.isError ? (
                <Panel>
                    <DataState kind="error" title="Could not load picks" action={<RetryButton onClick={() => q.refetch()} />}>
                        {(q.error as Error).message}
                    </DataState>
                </Panel>
            ) : picks.length === 0 ? (
                <Panel>
                    <DataState title="Nothing to show for this filter">{data?.mode === "quant" ? "The screen needs live feeds; some may be down." : undefined}</DataState>
                </Panel>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {picks.map((p, i) => (
                        <Pick key={p.id} p={p} i={i} />
                    ))}
                </div>
            )}

            <p className="text-[11px] text-faint">
                Generated research, not investment advice. Language models can be wrong or out of date; verify prices and filings before making any decision.
            </p>
        </div>
    );
}
