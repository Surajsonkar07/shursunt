"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, BookOpen, CheckCircle2, Cpu, Loader2, Play, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { Panel } from "@/components/terminal/Panel";
import { DataState, LiveDot, RetryButton } from "@/components/terminal/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfidenceBar, SideBadge } from "@/components/signals/SignalReport";
import { useIntegrationStatus } from "@/hooks/useMarket";
import { useRunSignal } from "@/hooks/useSignals";
import { fmtClockIST, fmtNumber, fmtPct, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AssetType } from "@/lib/market/types";
import type { ExpertResponse } from "@/lib/market/expertDesk";
import type { SignalResult } from "@/lib/market/signal";
import { evaluateTradeRules, type RuleStatus } from "@/lib/ta/ruleChecks";
import { buildTradePlaybook, RULE_GATE_HINGLISH } from "@/lib/ta/hinglishGuide";

interface Preset {
    symbol: string;
    label: string;
    type: AssetType;
    timeframe: Tf;
}

const TIMEFRAMES = [
    { value: "5m", label: "5m" },
    { value: "15m", label: "15m" },
    { value: "30m", label: "30m" },
    { value: "1h", label: "1H" },
    { value: "4h", label: "4H" },
    { value: "1d", label: "1D" },
    { value: "1w", label: "1W" },
] as const;

type Tf = (typeof TIMEFRAMES)[number]["value"];

const PRESETS: Preset[] = [
    { symbol: "BTC", label: "BTC", type: "crypto", timeframe: "4h" },
    { symbol: "ETH", label: "ETH", type: "crypto", timeframe: "4h" },
    { symbol: "SOL", label: "SOL", type: "crypto", timeframe: "4h" },
    { symbol: "RELIANCE", label: "RELIANCE", type: "stock", timeframe: "1d" },
    { symbol: "TCS", label: "TCS", type: "stock", timeframe: "1d" },
    { symbol: "^NSEI", label: "NIFTY 50", type: "stock", timeframe: "1d" },
];

function GateIcon({ status }: { status: RuleStatus }) {
    if (status === "pass") return <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-up" aria-hidden />;
    if (status === "warn") return <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden />;
    return <XCircle className="mt-0.5 size-3.5 shrink-0 text-down" aria-hidden />;
}

function StatusRow({ label, ok, detail }: { label: string; ok: boolean | null; detail: string }) {
    return (
        <li className="flex items-start gap-2.5 py-2">
            <span
                aria-hidden
                className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", ok === true ? "bg-up" : ok === false ? "bg-warn" : "bg-faint")}
            />
            <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-foreground">{label}</div>
                <div className="text-[11px] leading-snug text-muted-foreground">{detail}</div>
            </div>
        </li>
    );
}

/** End-to-end trading rule checker + Hinglish Entry/Exit playbook + 8-model consensus panel. */
export function RuleCheckerPanel() {
    const [symbol, setSymbol] = useState("BTC");
    const [type, setType] = useState<AssetType>("crypto");
    const [timeframe, setTimeframe] = useState<Tf>("4h");
    const [draftSymbol, setDraftSymbol] = useState("BTC");
    const [freshTick, setFreshTick] = useState(0);
    const [showHinglish, setShowHinglish] = useState(true);
    const [consensus, setConsensus] = useState<{ symbol: string; timeframe: Tf; result: SignalResult } | null>(null);
    const inputId = useId();

    const isIntraday = timeframe === "5m" || timeframe === "15m" || timeframe === "30m";

    const expert = useQuery({
        queryKey: ["overview-rule-checker", symbol, type, timeframe, freshTick],
        queryFn: async () => {
            const qFresh = freshTick > 0 ? "&fresh=1" : "";
            const res = await fetch(`/api/expert?symbol=${encodeURIComponent(symbol)}&type=${type}&timeframe=${timeframe}${qFresh}`);
            const json = (await res.json()) as ExpertResponse;
            if (!res.ok && !json.analysis) throw new Error(json.error || `HTTP ${res.status}`);
            return json;
        },
        staleTime: isIntraday ? 15_000 : 35_000,
        refetchInterval: isIntraday ? 30_000 : 90_000,
        retry: 1,
    });

    const status = useIntegrationStatus();
    const runSignal = useRunSignal();

    const analysis = expert.data?.analysis ?? null;
    const isIndex = symbol.startsWith("^");
    const px = (v: number | null | undefined) => (v == null ? "—" : isIndex ? fmtNumber(v) : fmtPrice(v, type));

    const report = useMemo(() => (analysis ? evaluateTradeRules(analysis) : null), [analysis]);
    const playbook = useMemo(() => (analysis && report ? buildTradePlaybook(analysis, report, px) : null), [analysis, report, isIndex, type]); // eslint-disable-line react-hooks/exhaustive-deps

    const selectPreset = (p: Preset) => {
        setSymbol(p.symbol);
        setDraftSymbol(p.symbol);
        setType(p.type);
        setTimeframe(p.timeframe);
    };

    const submitSymbol = (e: React.FormEvent) => {
        e.preventDefault();
        const clean = draftSymbol.trim().toUpperCase();
        if (!clean) return;
        setSymbol(clean);
    };

    const activeConsensus = consensus && consensus.symbol === symbol && consensus.timeframe === timeframe ? consensus.result : null;
    const st = status.data;

    return (
        <Panel
            id="rule-checker"
            title={
                <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" aria-hidden />
                    Trading rules, Hinglish guide &amp; model checker
                </span>
            }
            subtitle={
                analysis && expert.data
                    ? `Live from ${expert.data.source} · last bar ${fmtClockIST(analysis.asOf * 1000)} · ${analysis.bars} candles`
                    : "20-concept rule gates, Hinglish entry/exit guide, and live 8-model consensus"
            }
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        aria-pressed={showHinglish}
                        onClick={() => setShowHinglish((v) => !v)}
                        className={cn(
                            "inline-flex h-7 items-center gap-1 rounded-sm border px-2 text-[11px] font-medium transition-colors",
                            showHinglish ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground",
                        )}
                    >
                        <BookOpen className="size-3" aria-hidden />
                        Hinglish {showHinglish ? "ON" : "OFF"}
                    </button>
                    <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setFreshTick((n) => n + 1)}
                        disabled={expert.isFetching}
                        aria-label="Fetch fresh live data"
                        title="Fetch fresh live candles"
                    >
                        <RefreshCw className={cn("size-3.5", expert.isFetching && "animate-spin")} aria-hidden />
                    </Button>
                    <Link href={`/expert?symbol=${encodeURIComponent(symbol)}&type=${type}&timeframe=${timeframe}`} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                        Full worksheet <ArrowUpRight className="size-3.5" aria-hidden />
                    </Link>
                    {!isIndex && (
                        <Link href={`/predictions?predict=${encodeURIComponent(symbol)}&type=${type}&timeframe=${timeframe}`} className="hidden items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground sm:inline-flex">
                            Signals <ArrowUpRight className="size-3.5" aria-hidden />
                        </Link>
                    )}
                </div>
            }
        >
            {/* Instrument & timeframe selector bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface-2/60 px-3 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick instruments">
                    {PRESETS.map((p) => {
                        const active = symbol === p.symbol && type === p.type;
                        return (
                            <button
                                key={p.symbol}
                                type="button"
                                onClick={() => selectPreset(p)}
                                className={cn(
                                    "num h-7 rounded-sm border px-2 text-[11px] font-medium transition-colors",
                                    active ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-muted-foreground hover:text-foreground",
                                )}
                            >
                                {p.label}
                            </button>
                        );
                    })}
                </div>

                <form onSubmit={submitSymbol} className="flex flex-wrap items-center gap-2">
                    <Segmented
                        label="Rule checker market"
                        size="xs"
                        value={type}
                        options={[
                            { value: "crypto", label: "Crypto" },
                            { value: "stock", label: "NSE" },
                        ]}
                        onChange={(v) => {
                            setType(v);
                            const nextSym = v === "crypto" ? "BTC" : "RELIANCE";
                            setSymbol(nextSym);
                            setDraftSymbol(nextSym);
                            setTimeframe(v === "crypto" ? "4h" : "1d");
                        }}
                    />
                    <label htmlFor={inputId} className="sr-only">
                        Check symbol
                    </label>
                    <input
                        id={inputId}
                        value={draftSymbol}
                        onChange={(e) => setDraftSymbol(e.target.value.toUpperCase())}
                        placeholder={type === "crypto" ? "SOL" : "INFY"}
                        className="num h-7 w-24 rounded-sm border border-input bg-surface px-2 text-xs uppercase focus-visible:border-primary focus-visible:outline-none"
                    />
                    <Segmented label="Rule checker timeframe" size="xs" value={timeframe} options={TIMEFRAMES} onChange={setTimeframe} />
                    <Button type="submit" size="xs">
                        Check
                    </Button>
                </form>
            </div>

            <div className="grid divide-y xl:grid-cols-12 xl:divide-x xl:divide-y-0">
                {/* Left: Rule gates + Hinglish Entry/Exit Playbook + 20-concept groups */}
                <div className="xl:col-span-7">
                    {expert.isLoading ? (
                        <div className="space-y-3 p-4">
                            <Skeleton className="h-8 w-52" />
                            <Skeleton className="h-24 w-full" />
                            <Skeleton className="h-20 w-full" />
                        </div>
                    ) : expert.isError || !analysis || !report || !playbook ? (
                        <DataState
                            kind="offline"
                            title={`Could not check ${symbol.replace(/^\^/, "")}`}
                            action={<RetryButton onClick={() => expert.refetch()} />}
                        >
                            {(expert.error as Error | undefined)?.message ?? expert.data?.error ?? "Candle history unavailable right now."}
                        </DataState>
                    ) : (
                        <div className="divide-y">
                            {/* Verdict & Rule Tally */}
                            <div className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
                                <Badge
                                    mono
                                    tone={analysis.verdict.includes("BUY") ? "up" : analysis.verdict.includes("SELL") ? "down" : "neutral"}
                                    className="h-7 px-2.5 text-xs font-semibold"
                                >
                                    {analysis.verdict}
                                </Badge>
                                <div className="min-w-0">
                                    <div className="num flex items-center gap-2 text-base font-semibold">
                                        <span>
                                            {analysis.symbol.replace(/^\^/, "")} · {px(analysis.price)}
                                        </span>
                                        <LiveDot state="live" label="live" />
                                    </div>
                                    <div className="num text-[11px] text-muted-foreground">
                                        Score {analysis.score > 0 ? "+" : ""}
                                        {analysis.score} · Conviction {analysis.confidence}% · {analysis.timeframe}
                                    </div>
                                </div>
                                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                                    <Badge mono tone="up">
                                        {report.passed} pass
                                    </Badge>
                                    {report.warnings > 0 && (
                                        <Badge mono tone="warn">
                                            {report.warnings} watch
                                        </Badge>
                                    )}
                                    {report.failed > 0 && (
                                        <Badge mono tone="down">
                                            {report.failed} veto
                                        </Badge>
                                    )}
                                </div>
                            </div>

                            {/* Hinglish Entry, Why & Exit Playbook */}
                            <div className="space-y-2.5 bg-surface-2/35 px-3 py-3 sm:px-4" aria-label="Entry and exit playbook">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="label">Entry, Why &amp; Exit Guide (Hinglish)</span>
                                    <Badge tone={playbook.grade === "HIGH" ? "up" : playbook.grade === "MEDIUM" ? "primary" : "warn"}>
                                        {playbook.gradeLabel}
                                    </Badge>
                                </div>
                                <p className="text-[13px] font-medium text-foreground">{playbook.actionHeadline}</p>
                                <div className="grid gap-2.5 sm:grid-cols-2">
                                    <div className="rounded-sm border bg-surface p-2.5">
                                        <div className="label text-primary">Kab enter karein (When to enter)</div>
                                        <p className="mt-1 text-[12px] leading-relaxed text-foreground">{playbook.whenToEnter}</p>
                                    </div>
                                    <div className="rounded-sm border bg-surface p-2.5">
                                        <div className="label text-up">Kyun enter karein (Why)</div>
                                        <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug text-muted-foreground">
                                            {playbook.whyReasons.map((r) => (
                                                <li key={r}>{r}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                                <div className="rounded-sm border bg-surface p-2.5">
                                    <div className="label text-down">Kab exit karein (Stop-loss &amp; target booking)</div>
                                    <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug text-muted-foreground">
                                        {playbook.whenToExit.map((ex) => (
                                            <li key={ex}>{ex}</li>
                                        ))}
                                    </ul>
                                </div>
                                <p className="text-[11px] leading-snug text-faint">{playbook.accuracyNote}</p>
                            </div>

                            {/* 6 Rule Gates */}
                            <ul className="divide-y" aria-label="Trading rule gates">
                                {report.gates.map((g) => (
                                    <li key={g.id} className="px-3 py-2 sm:px-4">
                                        <div className="flex items-start gap-2.5">
                                            <GateIcon status={g.status} />
                                            <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                                                <span className="text-[12px] font-medium text-foreground">{g.label}</span>
                                                <span className="num block text-[11px] text-muted-foreground sm:text-right">{g.detail}</span>
                                            </div>
                                        </div>
                                        {showHinglish && RULE_GATE_HINGLISH[g.id] && (
                                            <p className="mt-0.5 pl-6 text-[11px] leading-snug text-faint">{RULE_GATE_HINGLISH[g.id]}</p>
                                        )}
                                    </li>
                                ))}
                            </ul>

                            {/* 6 Concept Groups */}
                            <div className="grid grid-cols-3 gap-px bg-border sm:grid-cols-6">
                                {analysis.groups.map((grp) => (
                                    <div key={grp.group} className="bg-surface px-2.5 py-2">
                                        <div className="label truncate">{grp.group}</div>
                                        <div className={cn("num mt-0.5 text-[13px] font-semibold", grp.score > 20 ? "text-up" : grp.score < -20 ? "text-down" : "text-foreground")}>
                                            {grp.score > 0 ? "+" : ""}
                                            {Math.round(grp.score)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Right: 8-Model Consensus + Pipeline Readiness */}
                <div className="flex flex-col divide-y xl:col-span-5">
                    <div className="space-y-3 p-3 sm:p-4">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <div className="label">8-model consensus check</div>
                                <p className="mt-0.5 text-[12px] text-muted-foreground">
                                    Technical, GBDT, LSTM, S/R, volume profile, news sentiment, CNN{st?.pythonEngine.online ? " & Python engine" : ""}.
                                </p>
                            </div>
                            {!isIndex && (
                                <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={runSignal.isPending}
                                    onClick={() =>
                                        runSignal.mutate(
                                            { symbol, type, timeframe },
                                            { onSuccess: ({ result }) => setConsensus({ symbol, timeframe, result }) },
                                        )
                                    }
                                >
                                    {runSignal.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                                    {runSignal.isPending ? "Running…" : "Run check"}
                                </Button>
                            )}
                        </div>

                        {isIndex && (
                            <div className="rounded-sm border bg-surface-2 px-3 py-2 text-[12px] text-muted-foreground">
                                Benchmark indices use the 20-concept rule checker on the left. Pick a traded stock or coin (e.g.{" "}
                                <button type="button" onClick={() => selectPreset(PRESETS[3])} className="font-medium text-primary hover:underline">
                                    RELIANCE
                                </button>{" "}
                                or{" "}
                                <button type="button" onClick={() => selectPreset(PRESETS[0])} className="font-medium text-primary hover:underline">
                                    BTC
                                </button>
                                ) to run the 8-model ML consensus.
                            </div>
                        )}

                        {runSignal.isError && <p className="text-[12px] text-down">{(runSignal.error as Error).message}</p>}

                        {activeConsensus && (
                            <div className="space-y-3 rounded-sm border bg-surface-2/40 p-3">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <SideBadge side={activeConsensus.signal} size="md" />
                                    <span className="num text-sm font-semibold">{symbol}</span>
                                    <span className="num text-xs text-muted-foreground">
                                        Target {fmtPrice(activeConsensus.predicted_price, type)} ({fmtPct(activeConsensus.prediction_change_percent)})
                                    </span>
                                    {activeConsensus.vote_summary && (
                                        <span className="num ml-auto text-[11px] text-muted-foreground">
                                            {activeConsensus.vote_summary.agree}/{activeConsensus.vote_summary.total} agree
                                        </span>
                                    )}
                                </div>
                                <ConfidenceBar value={activeConsensus.confidence} side={activeConsensus.signal} />
                                {activeConsensus.model_votes && activeConsensus.model_votes.length > 0 && (
                                    <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-2">
                                        {activeConsensus.model_votes.map((v) => (
                                            <li key={v.id} className="flex items-center gap-1.5 text-[11px]">
                                                <SideBadge side={v.side} size="sm" />
                                                <span className="truncate text-muted-foreground">{v.label}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="mt-auto px-3 py-3 sm:px-4">
                        <div className="mb-1 flex items-center justify-between">
                            <span className="label inline-flex items-center gap-1.5">
                                <Cpu className="size-3.5 text-accent" aria-hidden /> Models &amp; data feeds
                            </span>
                            <span className="text-[11px] text-faint">{status.isLoading ? "checking" : "live status"}</span>
                        </div>
                        <ul className="divide-y">
                            <StatusRow
                                label="Market feeds (Yahoo · CoinGecko · Binance)"
                                ok={st ? st.marketFeeds.yahoo && (st.marketFeeds.coingecko || st.marketFeeds.binance) : null}
                                detail={
                                    st
                                        ? `Yahoo ${st.marketFeeds.yahoo ? "up" : "down"} · CoinGecko ${st.marketFeeds.coingecko ? "up" : "down"} · Binance ${st.marketFeeds.binance ? "up" : "down"}`
                                        : "Checking live quotes and candle endpoints…"
                                }
                            />
                            <StatusRow
                                label="Built-in TypeScript ML & TA engine"
                                ok={true}
                                detail="20 rule checks + 8-model confluence across 5m–1W timeframes"
                            />
                            <StatusRow
                                label="Python FastAPI engine (LSTM + XGBoost + OpenCV)"
                                ok={st ? st.pythonEngine.online : null}
                                detail={
                                    st?.pythonEngine.online
                                        ? `Online at ${st.pythonEngine.url}`
                                        : "Optional — offline right now; signals run on built-in TypeScript models."
                                }
                            />
                        </ul>
                    </div>
                </div>
            </div>
        </Panel>
    );
}
