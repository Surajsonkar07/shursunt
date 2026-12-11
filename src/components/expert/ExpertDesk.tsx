"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Crosshair, Loader2, MessageSquareText, RefreshCw } from "lucide-react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { CandleChart, type PriceLevel } from "@/components/terminal/CandleChart";
import { DataState, RetryButton } from "@/components/terminal/DataState";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Change } from "@/components/terminal/Price";
import { useMarketList } from "@/hooks/useMarket";
import { fmtClockIST, fmtNumber, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AssetType } from "@/lib/market/types";
import type { Concept, ConceptGroup, ExpertAnalysis, Verdict } from "@/lib/ta/expert";
import type { ExpertResponse } from "@/lib/market/expertDesk";
import { evaluateTradeRules } from "@/lib/ta/ruleChecks";
import { buildTradePlaybook, CONCEPT_HINGLISH } from "@/lib/ta/hinglishGuide";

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

const GROUP_ORDER: ConceptGroup[] = ["Trend", "Momentum", "Volatility", "Volume", "Structure", "Pattern"];

function verdictTone(v: Verdict) {
    return v.includes("BUY") ? "up" : v.includes("SELL") ? "down" : "flat";
}

function VerdictBadge({ verdict }: { verdict: Verdict }) {
    const tone = verdictTone(verdict);
    return (
        <span
            className={cn(
                "num inline-flex h-12 items-center rounded-sm px-4 text-xl font-semibold tracking-wide",
                tone === "up" && "bg-up text-background",
                tone === "down" && "bg-down text-background",
                tone === "flat" && "bg-surface-3 text-foreground",
            )}
        >
            {verdict}
        </span>
    );
}

/** −100 … +100 meter with the BUY/SELL thresholds marked. */
function ScoreMeter({ score, label }: { score: number; label: string }) {
    const pos = ((Math.max(-100, Math.min(100, score)) + 100) / 200) * 100;
    return (
        <div>
            <div className="mb-1 flex items-baseline justify-between">
                <span className="label">{label}</span>
                <span className={cn("num text-[15px] font-semibold", score >= 18 ? "text-up" : score <= -18 ? "text-down" : "text-foreground")}>
                    {score > 0 ? "+" : ""}
                    {score}
                </span>
            </div>
            <div className="relative h-2 rounded-full bg-surface-3" role="img" aria-label={`${label}: ${score} on a scale from -100 to 100`}>
                <span className="absolute inset-y-0 left-0 w-[27.5%] rounded-l-full bg-down/25" />
                <span className="absolute inset-y-0 right-0 w-[27.5%] rounded-r-full bg-up/25" />
                {[41, 59].map((x) => (
                    <span key={x} className="absolute inset-y-0 w-px bg-border-strong" style={{ left: `${x}%` }} />
                ))}
                <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-foreground transition-[left] duration-500 ease-out" style={{ left: `${pos}%` }} />
            </div>
            <div className="num mt-1 flex justify-between text-[10px] text-faint">
                <span>−100 sell</span>
                <span>0</span>
                <span>buy +100</span>
            </div>
        </div>
    );
}

function Lean({ score }: { score: number }) {
    if (score > 0.25) return <Badge tone="up">bullish</Badge>;
    if (score < -0.25) return <Badge tone="down">bearish</Badge>;
    return <Badge>neutral</Badge>;
}

function Cell({ label, value, tone, sub }: { label: string; value: React.ReactNode; tone?: "up" | "down" | "primary"; sub?: React.ReactNode }) {
    return (
        <div className="min-w-0 bg-surface px-3 py-2.5">
            <div className="label truncate">{label}</div>
            <div className={cn("num mt-0.5 truncate text-[15px] font-semibold", tone === "up" && "text-up", tone === "down" && "text-down", tone === "primary" && "text-primary")}>{value}</div>
            {sub && <div className="num truncate text-[11px] text-muted-foreground">{sub}</div>}
        </div>
    );
}

function ConceptTable({ concepts, showHinglish }: { concepts: Concept[]; showHinglish: boolean }) {
    return (
        <div className="divide-y">
            {GROUP_ORDER.filter((g) => concepts.some((c) => c.group === g)).map((g) => {
                const rows = concepts.filter((c) => c.group === g);
                const w = rows.reduce((s, c) => s + c.weight, 0) || 1;
                const groupScore = Math.round((rows.reduce((s, c) => s + c.weight * c.score, 0) / w) * 100);
                return (
                    <section key={g} aria-label={g}>
                        <header className="flex items-center justify-between bg-surface-2 px-3 py-1.5 sm:px-4">
                            <h3 className="label font-sans tracking-[0.06em]">{g}</h3>
                            <span className={cn("num text-[11px] font-medium", groupScore > 20 ? "text-up" : groupScore < -20 ? "text-down" : "text-muted-foreground")}>
                                {groupScore > 0 ? "+" : ""}
                                {groupScore}
                            </span>
                        </header>
                        <ul className="divide-y">
                            {rows.map((c) => {
                                const h = CONCEPT_HINGLISH[c.id];
                                return (
                                    <li key={c.id} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] sm:px-4">
                                        <div className="min-w-0">
                                            <div className="text-[13px] font-medium">{c.name}</div>
                                            <div className="num truncate text-[12px] text-muted-foreground">{c.reading}</div>
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-[12px] leading-snug text-muted-foreground">{c.note}</p>
                                            {showHinglish && h && (
                                                <p className="rounded-sm bg-surface-2/70 px-2 py-1 text-[11px] leading-snug text-foreground">
                                                    <span className="font-medium text-primary">Hinglish: </span>
                                                    {h.meaning}{" "}
                                                    <span className="text-muted-foreground">
                                                        ({c.score >= 0 ? h.buyHint : h.sellHint})
                                                    </span>
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-start sm:justify-end">
                                            <Lean score={c.score} />
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                );
            })}
        </div>
    );
}

function PositionSizer({ a, px }: { a: ExpertAnalysis; px: (v: number | null | undefined) => string }) {
    const [capital, setCapital] = useState("100000");
    const [riskPct, setRiskPct] = useState("1");
    const capId = useId();
    const riskId = useId();
    if (a.plan.side === "none" || a.plan.stop == null) return null;
    const perUnit = Math.abs(a.price - a.plan.stop);
    const cap = Number(capital) || 0;
    const rp = Number(riskPct) || 0;
    const riskAmount = (cap * rp) / 100;
    const qty = perUnit > 0 ? riskAmount / perUnit : 0;
    const value = qty * a.price;
    const cur = a.type === "stock" ? "₹" : "$";
    return (
        <Panel title="Position size" subtitle="How much to hold so the stop costs a fixed share of capital">
            <div className="space-y-3 p-3 sm:p-4">
                <div className="grid grid-cols-2 gap-3">
                    <label htmlFor={capId} className="flex flex-col gap-1">
                        <span className="label">Capital ({cur})</span>
                        <input id={capId} inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-9 rounded-sm border border-input bg-surface px-2 text-sm focus-visible:border-primary focus-visible:outline-none" />
                    </label>
                    <label htmlFor={riskId} className="flex flex-col gap-1">
                        <span className="label">Risk per idea (%)</span>
                        <input id={riskId} inputMode="decimal" value={riskPct} onChange={(e) => setRiskPct(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-9 rounded-sm border border-input bg-surface px-2 text-sm focus-visible:border-primary focus-visible:outline-none" />
                    </label>
                </div>
                <dl className="space-y-1 text-[13px]">
                    <div className="flex justify-between">
                        <dt className="text-muted-foreground">Money at risk</dt>
                        <dd className="num">
                            {cur}
                            {fmtNumber(riskAmount)}
                        </dd>
                    </div>
                    <div className="flex justify-between">
                        <dt className="text-muted-foreground">Risk per unit (price → stop)</dt>
                        <dd className="num">{px(perUnit)}</dd>
                    </div>
                    <div className="flex justify-between">
                        <dt className="text-muted-foreground">Quantity</dt>
                        <dd className="num font-semibold">{qty >= 100 ? Math.floor(qty).toLocaleString("en-IN") : qty.toFixed(qty >= 1 ? 2 : 4)}</dd>
                    </div>
                    <div className="flex justify-between">
                        <dt className="text-muted-foreground">Position value</dt>
                        <dd className="num">
                            {cur}
                            {fmtNumber(value)}
                        </dd>
                    </div>
                </dl>
                {value > cap && cap > 0 && (
                    <p className="rounded-sm bg-warn-soft px-2 py-1.5 text-[12px]">That is more than your capital — it would need leverage. Use a smaller risk % or skip the idea.</p>
                )}
            </div>
        </Panel>
    );
}

function SecondOpinion({ a }: { a: ExpertAnalysis }) {
    const m = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/expert/opinion", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ symbol: a.symbol, type: a.type, timeframe: a.timeframe }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            return json as { opinion: string; model: string };
        },
    });
    return (
        <Panel title="AI second opinion" subtitle="A language model reviews the worksheet above — it sees only these numbers">
            <div className="space-y-3 p-3 sm:p-4">
                {m.data ? (
                    <>
                        <p className="whitespace-pre-line text-[13px] leading-relaxed">{m.data.opinion}</p>
                        <p className="text-[11px] text-faint">Written by {m.data.model}. Models can be wrong; the rule-based verdict above is the reference.</p>
                    </>
                ) : (
                    <p className="text-[13px] text-muted-foreground">Optional. Takes 10–40 seconds on the free models.</p>
                )}
                {m.isError && <p className="text-[12px] text-down">{(m.error as Error).message}</p>}
                <Button size="sm" onClick={() => m.mutate()} disabled={m.isPending}>
                    {m.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageSquareText aria-hidden />}
                    {m.isPending ? "Asking…" : m.data ? "Ask again" : "Ask for a second opinion"}
                </Button>
            </div>
        </Panel>
    );
}

function Report({ a, source, generatedAt }: { a: ExpertAnalysis; source: string; generatedAt: string }) {
    const [showHinglish, setShowHinglish] = useState(true);
    const isIndex = a.symbol.startsWith("^");
    const px = (v: number | null | undefined) => (v == null ? "—" : isIndex ? fmtNumber(v) : fmtPrice(v, a.type));
    const tone = verdictTone(a.verdict);
    const p = a.plan;
    const ruleReport = useMemo(() => evaluateTradeRules(a), [a]);
    const playbook = useMemo(() => buildTradePlaybook(a, ruleReport, px), [a, ruleReport]); // eslint-disable-line react-hooks/exhaustive-deps

    const levels: PriceLevel[] = useMemo(() => {
        const out: PriceLevel[] = [];
        if (a.levels.support[0]) out.push({ price: a.levels.support[0], label: "S", tone: "muted" });
        if (a.levels.resistance[0]) out.push({ price: a.levels.resistance[0], label: "R", tone: "muted" });
        if (p.side !== "none") {
            if (p.stop) out.push({ price: p.stop, label: "Invalidation", tone: "down" });
            if (p.target1) out.push({ price: p.target1, label: "T1", tone: "up" });
            if (p.target2) out.push({ price: p.target2, label: "T2", tone: "up" });
        }
        return out;
    }, [a.levels.support, a.levels.resistance, p.side, p.stop, p.target1, p.target2]);

    const bt = a.backtest;
    const pct = (v: number | null) => (v == null ? "—" : `${v.toFixed(0)}%`);

    return (
        <div className="space-y-4">
            {/* Verdict */}
            <Panel
                title={`${a.symbol.replace(/^\^/, "")} · ${a.timeframe} · final call`}
                subtitle={`${a.bars} candles from ${source} · last bar ${fmtClockIST(a.asOf * 1000)} · computed ${fmtClockIST(generatedAt)}`}
            >
                <div className="grid gap-0 divide-y lg:grid-cols-[1.1fr_1fr] lg:divide-x lg:divide-y-0">
                    <div className="space-y-4 p-3 sm:p-4">
                        <div className="flex flex-wrap items-center gap-3">
                            <VerdictBadge verdict={a.verdict} />
                            <div>
                                <div className="num text-2xl font-semibold">{px(a.price)}</div>
                                <div className="text-[12px] text-muted-foreground">
                                    <span title="How strongly the evidence agrees, adjusted for how this score has done on this instrument. Not a probability of profit.">Conviction</span>{" "}
                                    <span className="num font-medium text-foreground">{a.confidence}%</span>
                                </div>
                            </div>
                        </div>
                        <p className="text-[14px] leading-relaxed">{a.headline}</p>
                        <ScoreMeter score={a.score} label="Blended score" />
                        <p className="text-[11px] leading-snug text-muted-foreground">
                            Chart {Math.round(a.weights.technical * 100)}% (score {a.techScore > 0 ? "+" : ""}
                            {a.techScore}) · higher timeframes {Math.round(a.weights.higherTimeframes * 100)}% · market leaders {Math.round(a.weights.leaders * 100)}%. BUY from +18, STRONG from +45; mirrored for SELL.
                        </p>
                        {a.adjustments.length > 0 && (
                            <ul className="space-y-1.5">
                                {a.adjustments.map((t) => (
                                    <li key={t} className="rounded-sm bg-warn-soft px-2.5 py-1.5 text-[12px] leading-snug">
                                        <span className="font-semibold">Graded down: </span>
                                        {t}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <div className="flex flex-col">
                        <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-3">
                            {p.side === "none" ? (
                                <>
                                    <Cell label="Long above" value={px(p.breakoutAbove)} tone="up" />
                                    <Cell label="Short below" value={px(p.breakdownBelow)} tone="down" />
                                    <Cell label="1 ATR" value={px(a.projection.atr)} sub={`${a.projection.atrPct.toFixed(2)}% of price`} />
                                </>
                            ) : (
                                <>
                                    <Cell label={p.side === "long" ? "Buy zone" : "Sell zone"} value={px(p.entryLow) === px(p.entryHigh) ? px(p.entryHigh) : `${px(p.entryLow)} – ${px(p.entryHigh)}`} />
                                    <Cell label="Invalidation" value={px(p.stop)} tone="down" sub={p.riskPct != null ? `${p.riskPct.toFixed(1)}% risk` : undefined} />
                                    <Cell label="Reward / risk" value={p.rr1 != null ? `${p.rr1.toFixed(1)}R · ${p.rr2?.toFixed(1)}R` : "—"} tone="primary" />
                                    <Cell label="Objective 1" value={px(p.target1)} tone="up" />
                                    <Cell label="Objective 2" value={px(p.target2)} tone="up" />
                                    <Cell label="1 ATR" value={px(a.projection.atr)} sub={`${a.projection.atrPct.toFixed(2)}% of price`} />
                                </>
                            )}
                        </div>
                        <p className="border-t px-3 py-2.5 text-[13px] leading-relaxed sm:px-4">{p.note}</p>
                        <div className="mt-auto border-t px-3 py-2.5 sm:px-4">
                            <div className="label mb-1">Model projection · {a.projection.horizonLabel}</div>
                            <div className="num flex flex-wrap items-baseline gap-x-3 text-[13px]">
                                <span className="text-muted-foreground">{px(a.projection.low)}</span>
                                <span className={cn("text-[17px] font-semibold", tone === "up" && "text-up", tone === "down" && "text-down")}>{px(a.projection.expected)}</span>
                                <span className="text-muted-foreground">{px(a.projection.high)}</span>
                                <Change value={((a.projection.expected - a.price) / a.price) * 100} className="text-[12px]" />
                            </div>
                            <p className="mt-1 text-[11px] text-faint">Expected drift from the score, inside a volatility band of ±0.8 ATR × √bars. A range to plan around, not a promise.</p>
                        </div>
                    </div>
                </div>
            </Panel>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <Panel title="Chart" subtitle="EMA 9 / 21 / 50 / 200 with the plan's levels" className="xl:col-span-8">
                    <CandleChart key={`${a.symbol}-${a.timeframe}`} symbol={a.symbol} type={a.type} defaultInterval={a.timeframe as Tf} height={400} levels={levels} emas={[9, 21, 50, 200]} />
                </Panel>

                <div className="space-y-4 xl:col-span-4">
                    <Panel title="Timeframe alignment" subtitle="Trade the small chart in the direction of the big one">
                        <ul className="divide-y">
                            {a.timeframes.map((t) => (
                                <li key={t.timeframe} className="flex items-center gap-3 px-3 py-2 sm:px-4">
                                    <span className="num w-10 text-[13px] font-semibold">{t.timeframe}</span>
                                    <Badge tone={t.label === "Uptrend" ? "up" : t.label === "Downtrend" ? "down" : "neutral"}>{t.label.toLowerCase()}</Badge>
                                    {t.primary && <span className="text-[10px] text-faint">this chart</span>}
                                    <span className="num ml-auto text-[11px] text-muted-foreground">
                                        {t.rsi != null ? `RSI ${t.rsi.toFixed(0)}` : ""}
                                        {t.aboveEma200 != null ? ` · ${t.aboveEma200 ? "above" : "below"} 200` : ""}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </Panel>

                    <Panel title={a.type === "crypto" ? "Market leaders: BTC and ETH" : "Benchmarks: NIFTY 50 and NIFTY BANK"} subtitle={`How much ${a.symbol.replace(/^\^/, "")} follows them on ${a.timeframe} bars`}>
                        {a.leaders.length === 0 ? (
                            <p className="p-3 text-[13px] text-muted-foreground sm:p-4">{a.leaderNote}</p>
                        ) : (
                            <>
                                <ul className="divide-y">
                                    {a.leaders.map((l) => (
                                        <li key={l.symbol} className="space-y-1.5 px-3 py-2.5 sm:px-4">
                                            <div className="flex items-center gap-2">
                                                <Link href={`/expert?symbol=${encodeURIComponent(l.symbol)}&type=${a.type}&timeframe=${a.timeframe}`} className="text-[13px] font-semibold hover:text-primary">
                                                    {l.name}
                                                </Link>
                                                <Badge tone={l.trendLabel === "Uptrend" ? "up" : l.trendLabel === "Downtrend" ? "down" : "neutral"}>{l.trendLabel.toLowerCase()}</Badge>
                                                <Change value={l.changePct} className="ml-auto text-[12px]" />
                                            </div>
                                            <dl className="num grid grid-cols-2 gap-2 text-[12px] min-[400px]:grid-cols-4">
                                                <div>
                                                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Correlation</dt>
                                                    <dd className="font-medium">{l.corr != null ? l.corr.toFixed(2) : "—"}</dd>
                                                </div>
                                                <div title="Correlation with the leader's previous bar. Above about 0.15 means it tends to follow with a delay.">
                                                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Lag-1</dt>
                                                    <dd className="font-medium">{l.lagCorr != null ? l.lagCorr.toFixed(2) : "—"}</dd>
                                                </div>
                                                <div>
                                                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Beta</dt>
                                                    <dd className="font-medium">{l.beta != null ? `${l.beta.toFixed(2)}×` : "—"}</dd>
                                                </div>
                                                <div>
                                                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Rel. str.</dt>
                                                    <dd className={cn("font-medium", (l.relStrengthPct ?? 0) > 0 ? "text-up" : (l.relStrengthPct ?? 0) < 0 ? "text-down" : "")}>
                                                        {l.relStrengthPct != null ? `${l.relStrengthPct > 0 ? "+" : ""}${l.relStrengthPct.toFixed(1)}%` : "—"}
                                                    </dd>
                                                </div>
                                            </dl>
                                            <p className="text-[12px] leading-snug text-muted-foreground">{l.note}</p>
                                        </li>
                                    ))}
                                </ul>
                                <p className="border-t px-3 py-2.5 text-[13px] leading-relaxed sm:px-4">{a.leaderNote}</p>
                            </>
                        )}
                    </Panel>
                </div>
            </div>

            <Panel
                title="Entry, Why & Exit Playbook (Hinglish)"
                subtitle="High-alignment setup check — kab buy/sell karein, kyun, aur kab exit karein"
                actions={
                    <Badge tone={playbook.grade === "HIGH" ? "up" : playbook.grade === "MEDIUM" ? "primary" : "warn"}>
                        {playbook.gradeLabel}
                    </Badge>
                }
            >
                <div className="space-y-3 p-3 sm:p-4">
                    <p className="text-[14px] font-semibold text-foreground">{playbook.actionHeadline}</p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-sm border bg-surface-2/40 p-3">
                            <div className="label text-primary">1. Kab enter karein</div>
                            <p className="mt-1.5 text-[13px] leading-relaxed">{playbook.whenToEnter}</p>
                        </div>
                        <div className="rounded-sm border bg-surface-2/40 p-3">
                            <div className="label text-up">2. Kyun enter karein</div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-muted-foreground">
                                {playbook.whyReasons.map((r) => (
                                    <li key={r}>{r}</li>
                                ))}
                            </ul>
                        </div>
                        <div className="rounded-sm border bg-surface-2/40 p-3">
                            <div className="label text-down">3. Kab exit karein</div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-muted-foreground">
                                {playbook.whenToExit.map((ex) => (
                                    <li key={ex}>{ex}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <p className="text-[11px] leading-snug text-faint">{playbook.accuracyNote}</p>
                </div>
            </Panel>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <Panel
                    title={`Checklist · ${a.concepts.length} concepts`}
                    subtitle="Each check votes bullish, bearish or neutral with a weight; the chart score is their weighted average"
                    className="xl:col-span-8"
                    actions={
                        <button
                            type="button"
                            aria-pressed={showHinglish}
                            onClick={() => setShowHinglish((v) => !v)}
                            className={cn(
                                "inline-flex h-6 items-center rounded-sm border px-2 text-[11px] font-medium",
                                showHinglish ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground",
                            )}
                        >
                            Hinglish {showHinglish ? "ON" : "OFF"}
                        </button>
                    }
                >
                    <ConceptTable concepts={a.concepts} showHinglish={showHinglish} />
                </Panel>

                <div className="space-y-4 xl:col-span-4">
                    <Panel title="Trader's notes">
                        <div className="space-y-2.5 p-3 text-[13px] leading-relaxed sm:p-4">
                            {a.notes.map((n) => (
                                <p key={n.slice(0, 40)}>{n}</p>
                            ))}
                        </div>
                        <div className="border-t p-3 sm:p-4">
                            <div className="label mb-1.5">What would change my mind</div>
                            <ul className="list-disc space-y-1 pl-5 text-[13px] leading-snug text-muted-foreground">
                                {a.invalidation.map((t) => (
                                    <li key={t}>{t}</li>
                                ))}
                            </ul>
                        </div>
                    </Panel>

                    <Panel title="Has this score worked here?" subtitle={`Chart-only score replayed over the last ${bt.barsTested} bars, judged ${bt.horizonBars} bars later`}>
                        <dl className="grid grid-cols-3 gap-px bg-border text-[13px]">
                            <Cell label="Buy signals" value={bt.longSignals} sub={`${pct(bt.longHitRate)} rose`} tone={bt.longHitRate != null && bt.longHitRate > (bt.baselineUpRate ?? 50) ? "up" : undefined} />
                            <Cell label="Sell signals" value={bt.shortSignals} sub={`${pct(bt.shortHitRate)} fell`} tone={bt.shortHitRate != null && bt.shortHitRate > 100 - (bt.baselineUpRate ?? 50) ? "up" : undefined} />
                            <Cell label="Any bar rose" value={pct(bt.baselineUpRate)} sub="baseline" />
                        </dl>
                        <p className="num border-t px-3 py-2 text-[12px] text-muted-foreground sm:px-4">
                            Avg move after a buy: {bt.longAvgReturnPct != null ? `${bt.longAvgReturnPct > 0 ? "+" : ""}${bt.longAvgReturnPct.toFixed(2)}%` : "—"} · after a sell: {bt.shortAvgReturnPct != null ? `${bt.shortAvgReturnPct > 0 ? "+" : ""}${bt.shortAvgReturnPct.toFixed(2)}%` : "—"}
                        </p>
                        <p className="border-t px-3 py-2 text-[11px] leading-snug text-faint sm:px-4">{bt.note}</p>
                    </Panel>

                    <PositionSizer a={a} px={px} />
                    <SecondOpinion a={a} />
                </div>
            </div>

            <p className="text-[11px] leading-snug text-faint">
                Rule-based technical analysis for research. It reads price, volume and correlation only — no fundamentals, news or order flow — and it is wrong regularly, which is why every call carries an invalidation level. Not investment advice; ShursunT places no trades.
            </p>
        </div>
    );
}

export function ExpertDesk({ initialSymbol, initialType, initialTimeframe }: { initialSymbol?: string; initialType?: AssetType; initialTimeframe?: string }) {
    const startType: AssetType = initialType ?? "crypto";
    const startTf: Tf = (TIMEFRAMES.some((t) => t.value === initialTimeframe) ? initialTimeframe : startType === "stock" ? "1d" : "4h") as Tf;
    const [type, setType] = useState<AssetType>(startType);
    const [symbol, setSymbol] = useState((initialSymbol || (startType === "stock" ? "RELIANCE" : "SOL")).toUpperCase());
    const [tf, setTf] = useState<Tf>(startTf);
    const [active, setActive] = useState({ symbol: symbol.toUpperCase(), type: startType, tf: startTf });
    const [freshTick, setFreshTick] = useState(0);
    const list = useMarketList(type);
    const listId = useId();
    const inputId = useId();
    const isIntraday = active.tf === "5m" || active.tf === "15m" || active.tf === "30m";

    const q = useQuery({
        queryKey: ["expert", active.type, active.symbol, active.tf, freshTick],
        queryFn: async () => {
            const qFresh = freshTick > 0 ? "&fresh=1" : "";
            const res = await fetch(`/api/expert?symbol=${encodeURIComponent(active.symbol)}&type=${active.type}&timeframe=${active.tf}${qFresh}`);
            const json = (await res.json()) as ExpertResponse;
            if (!json.analysis) throw new Error(json.error || `HTTP ${res.status}`);
            return json;
        },
        staleTime: isIntraday ? 15_000 : 30_000,
        refetchInterval: isIntraday ? 30_000 : 90_000,
        retry: false,
    });

    const run = (next?: Partial<typeof active>) => {
        const s = (next?.symbol ?? symbol).trim().toUpperCase();
        if (!s) return;
        setActive({ symbol: s, type: next?.type ?? type, tf: next?.tf ?? tf });
    };

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Analysis"
                title="Trader desk"
                description="One instrument worked through the way an experienced trader would: trend with EMA 9/21/50/200, momentum, volatility, volume, structure and the signal candle — then the higher timeframes and how much Bitcoin and Ethereum (or NIFTY) are steering it — ending in one call with a plan and an exit."
            />

            <Panel bodyClassName="p-3 sm:p-4">
                <form
                    className="flex flex-col gap-3 lg:flex-row lg:items-end"
                    onSubmit={(e) => {
                        e.preventDefault();
                        run();
                    }}
                >
                    <div className="flex flex-col gap-1.5">
                        <span className="label">Market</span>
                        <Segmented
                            label="Market"
                            value={type}
                            options={[
                                { value: "crypto", label: "Crypto" },
                                { value: "stock", label: "NSE" },
                            ]}
                            onChange={(v) => {
                                const s = v === "stock" ? "RELIANCE" : "SOL";
                                const t: Tf = v === "stock" ? "1d" : "4h";
                                setType(v);
                                setSymbol(s);
                                setTf(t);
                                run({ type: v, symbol: s, tf: t });
                            }}
                        />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <label htmlFor={inputId} className="label">
                            Symbol
                        </label>
                        <input
                            id={inputId}
                            list={listId}
                            value={symbol}
                            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder={type === "stock" ? "e.g. TCS" : "e.g. SOL, DOGE, LINK"}
                            className="num h-9 w-full rounded-sm border border-input bg-surface px-3 text-sm uppercase focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                        />
                        <datalist id={listId}>
                            {(list.data?.items ?? []).slice(0, 200).map((s) => (
                                <option key={s.symbol} value={s.symbol}>
                                    {s.name}
                                </option>
                            ))}
                        </datalist>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <span className="label">Chart timeframe</span>
                        <Segmented
                            label="Chart timeframe"
                            value={tf}
                            options={TIMEFRAMES}
                            onChange={(v) => {
                                setTf(v);
                                run({ tf: v });
                            }}
                        />
                    </div>
                    <Button type="submit" variant="primary" disabled={q.isFetching} className="lg:w-36">
                        {q.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : <Crosshair aria-hidden />}
                        {q.isFetching ? "Reading…" : "Analyse"}
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => setFreshTick((n) => n + 1)} aria-label="Refresh analysis" title="Fetch fresh live data">
                        <RefreshCw className={q.isFetching ? "animate-spin" : undefined} aria-hidden />
                    </Button>
                </form>
            </Panel>

            {q.isLoading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Analysing">
                    <Skeleton className="h-64 w-full" />
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                        <Skeleton className="h-[440px] xl:col-span-8" />
                        <Skeleton className="h-[440px] xl:col-span-4" />
                    </div>
                </div>
            ) : q.isError ? (
                <Panel>
                    <DataState kind="offline" title={`Could not analyse ${active.symbol}`} action={<RetryButton onClick={() => q.refetch()} />}>
                        {(q.error as Error).message} {active.type === "crypto" ? "Crypto symbols must trade against USDT on Binance (BTC, ETH, SOL, …)." : "NSE symbols are the exchange tickers (RELIANCE, TCS, INFY, …)."}
                    </DataState>
                </Panel>
            ) : q.data?.analysis ? (
                <Report a={q.data.analysis} source={q.data.source} generatedAt={q.data.generatedAt} />
            ) : null}
        </div>
    );
}
