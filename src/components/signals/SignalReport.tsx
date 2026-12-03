"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { fmtAgo, fmtNumber, fmtPct, fmtPrice } from "@/lib/format";
import type { SignalResult, SignalSide } from "@/lib/market/signal";
import { MODEL_VOTE_HINGLISH, SIGNAL_INDICATOR_HINGLISH } from "@/lib/ta/hinglishGuide";

export function SideBadge({ side, size = "md" }: { side: SignalSide; size?: "sm" | "md" | "lg" }) {
    return (
        <span
            className={cn(
                "num inline-flex items-center justify-center rounded-sm font-semibold tracking-wide",
                size === "sm" && "h-5 min-w-10 px-1.5 text-[10px]",
                size === "md" && "h-6 min-w-12 px-2 text-[11px]",
                size === "lg" && "h-9 min-w-20 px-3 text-base",
                side === "BUY" && "bg-up text-background",
                side === "SELL" && "bg-down text-background",
                side === "HOLD" && "bg-surface-3 text-foreground",
            )}
        >
            {side}
        </span>
    );
}

/** Horizontal confidence meter, 0–100. */
export function ConfidenceBar({ value, side }: { value: number; side: SignalSide }) {
    const v = Math.max(0, Math.min(100, value));
    return (
        <div className="flex items-center gap-2" aria-label={`Confidence ${Math.round(v)} percent`}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                <div
                    className={cn("h-full rounded-full transition-[width] duration-500 ease-out", side === "BUY" ? "bg-up" : side === "SELL" ? "bg-down" : "bg-muted-foreground")}
                    style={{ width: `${v}%` }}
                />
            </div>
            <span className="num w-9 text-right text-xs font-medium">{Math.round(v)}%</span>
        </div>
    );
}

function Level({ label, value, tone, sub }: { label: string; value: string; tone?: "up" | "down" | "primary"; sub?: string }) {
    return (
        <div className="min-w-0 px-3 py-2.5">
            <div className="label">{label}</div>
            <div className={cn("num mt-0.5 truncate text-[15px] font-semibold", tone === "up" && "text-up", tone === "down" && "text-down", tone === "primary" && "text-primary")}>
                {value}
            </div>
            {sub && <div className="num text-[11px] text-muted-foreground">{sub}</div>}
        </div>
    );
}

const IND_LABEL: Record<string, { label: string; fmt: (v: number) => string }> = {
    rsi14: { label: "RSI 14", fmt: (v) => v.toFixed(1) },
    macd_histogram: { label: "MACD hist", fmt: (v) => v.toFixed(3) },
    adx: { label: "ADX", fmt: (v) => v.toFixed(1) },
    bb_position: { label: "Bollinger %B", fmt: (v) => v.toFixed(2) },
    vwap_deviation: { label: "VWAP dev", fmt: (v) => `${v.toFixed(2)}%` },
    volume_ratio: { label: "Vol / avg", fmt: (v) => `${v.toFixed(2)}×` },
    supertrend_direction: { label: "Supertrend", fmt: (v) => (v > 0 ? "Up" : v < 0 ? "Down" : "Flat") },
    ichimoku_signal: { label: "Ichimoku", fmt: (v) => (v > 0 ? "Bullish" : v < 0 ? "Bearish" : "Neutral") },
};

export function SignalReport({ r, symbol }: { r: SignalResult; symbol: string }) {
    const [showHinglish, setShowHinglish] = useState(true);
    const type = r.type;
    const side = r.signal;
    const votes = r.model_votes ?? [];
    const tally = r.vote_summary;
    const indicators = Object.entries(r.indicators ?? {}).filter(([k, v]) => IND_LABEL[k] && typeof v === "number" && Number.isFinite(v));
    const patterns = [...new Set([...(r.patterns ?? []), ...(r.visual_patterns ?? [])])].filter(Boolean).slice(0, 12);
    const sentiment = (r.models?.sentiment as { label?: string; score?: number; articles?: number } | undefined) ?? r.sentiment;

    return (
        <div className="@container divide-y">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 sm:px-4">
                <SideBadge side={side} size="lg" />
                <div className="min-w-0">
                    <div className="num text-lg font-semibold">{symbol.toUpperCase()}</div>
                    <div className="text-[11px] text-muted-foreground">
                        {r.timeframe} horizon · {r.market_regime ?? "—"} regime{tally ? ` · ${tally.agree} of ${tally.total} models agree` : ""}
                        {r.prediction_time ? ` · ${fmtAgo(r.prediction_time)}` : ""}
                    </div>
                </div>
                <div className="flex w-full items-center gap-3 @md:ml-auto @md:w-auto">
                    <div className="min-w-0 flex-1 @md:w-44">
                        <div className="label mb-1">Model confidence</div>
                        <ConfidenceBar value={r.confidence} side={side} />
                    </div>
                    <button
                        type="button"
                        aria-pressed={showHinglish}
                        onClick={() => setShowHinglish((v) => !v)}
                        className={cn(
                            "mt-3 inline-flex h-6 shrink-0 items-center rounded-sm border px-2 text-[11px] font-medium",
                            showHinglish ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground",
                        )}
                    >
                        Hinglish {showHinglish ? "ON" : "OFF"}
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-px bg-border @md:grid-cols-3 @3xl:grid-cols-5 [&>*]:bg-surface [&>*:last-child]:col-span-2 @md:[&>*:last-child]:col-span-2 @3xl:[&>*:last-child]:col-span-1">
                <Level label="Last price" value={fmtPrice(r.current_price, type)} />
                <Level
                    label="Model target"
                    value={fmtPrice(r.predicted_price, type)}
                    tone={r.prediction_change_percent > 0 ? "up" : r.prediction_change_percent < 0 ? "down" : undefined}
                    sub={fmtPct(r.prediction_change_percent)}
                />
                <Level label="Invalidation" value={side === "HOLD" ? "—" : fmtPrice(r.stop_loss, type)} tone="down" />
                <Level label="Objective" value={side === "HOLD" || !r.take_profit ? "—" : fmtPrice(r.take_profit, type)} tone="up" />
                <Level label="Reward / risk" value={r.risk_reward_ratio ? `${r.risk_reward_ratio.toFixed(2)}×` : "—"} tone="primary" />
            </div>

            {r.regime_filter === "BLOCKED_CHOPPY" && (
                <p className="bg-warn-soft px-4 py-2 text-[12px]">
                    Regime filter: ADX shows a choppy market, so directional calls are suppressed and the engine reports HOLD.
                </p>
            )}

            {r.downgrade_reason && <p className="bg-warn-soft px-4 py-2 text-[12px]">{r.downgrade_reason}</p>}

            {showHinglish && (
                <div className="space-y-1 bg-surface-2/40 px-3 py-2.5 text-[12px] leading-relaxed sm:px-4">
                    <div className="label text-primary">Entry &amp; Exit Summary (Hinglish)</div>
                    {side === "HOLD" ? (
                        <p className="text-muted-foreground">
                            <span className="font-medium text-foreground">Abhi WAIT karein:</span>{" "}
                            {r.regime_filter === "BLOCKED_CHOPPY"
                                ? "Market choppy (ADX < 20) hai, isliye engine ne safe rehne ke liye HOLD diya hai."
                                : "Sabhi models aur risk/reward abhi ek direction mein confirm nahi hain — clear breakout/pullback ka wait karein."}
                        </p>
                    ) : (
                        <p className="text-muted-foreground">
                            <span className="font-medium text-foreground">
                                {side === "BUY" ? "BUY setup" : "SELL setup"} ({Math.round(r.confidence)}% confidence):
                            </span>{" "}
                            Entry {fmtPrice(r.current_price, type)} ke aas-paas ({r.timeframe} candle close confirm hone par).{" "}
                            <span className="font-medium text-down">Stop-Loss (Exit):</span> {fmtPrice(r.stop_loss, type)} ke {side === "BUY" ? "niche" : "upar"} close par turant exit karein.{" "}
                            {r.take_profit ? (
                                <>
                                    <span className="font-medium text-up">Profit Target:</span> {fmtPrice(r.take_profit, type)} (R:R {r.risk_reward_ratio?.toFixed(2) ?? "—"}×) par profit book ya SL trail karein.
                                </>
                            ) : null}
                        </p>
                    )}
                </div>
            )}

            {votes.length > 0 && (
                <div className="px-3 py-3 sm:px-4">
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="label">Model votes</span>
                        {tally && (
                            <span className="num text-[11px] text-muted-foreground">
                                {tally.agree} with the call · {tally.oppose} against · {tally.neutral} neutral
                            </span>
                        )}
                    </div>
                    <ul className="grid gap-x-6 gap-y-2 @lg:grid-cols-2">
                        {votes.map((v) => (
                            <li key={v.id} className="space-y-0.5 text-[13px]" title={v.detail}>
                                <div className="flex items-center gap-2">
                                    <SideBadge side={v.side} size="sm" />
                                    <span className="truncate">{v.label}</span>
                                    {v.confidence != null && <span className="num ml-auto text-[11px] text-muted-foreground">{Math.round(v.confidence <= 1 ? v.confidence * 100 : v.confidence)}%</span>}
                                </div>
                                {showHinglish && MODEL_VOTE_HINGLISH[v.id] && (
                                    <p className="pl-12 text-[11px] leading-snug text-faint">{MODEL_VOTE_HINGLISH[v.id]}</p>
                                )}
                            </li>
                        ))}
                    </ul>
                    <p className="mt-2 text-[11px] leading-snug text-faint">
                        A model counts as BUY or SELL only when its lean is clear; a weak lean is shown, and counted, as HOLD. Confidence rises with models that agree and falls with each one against.
                    </p>
                </div>
            )}

            <div className="grid gap-0 divide-y @lg:grid-cols-2 @lg:divide-x @lg:divide-y-0">
                <div className="px-3 py-3 sm:px-4">
                    <div className="label mb-2">Indicators</div>
                    {indicators.length ? (
                        <dl className="grid grid-cols-1 gap-y-2 @sm:grid-cols-2 @sm:gap-x-4">
                            {indicators.map(([k, v]) => (
                                <div key={k} className="text-[13px]">
                                    <div className="flex items-baseline justify-between gap-2">
                                        <dt className="text-muted-foreground">{IND_LABEL[k].label}</dt>
                                        <dd className="num font-medium">{IND_LABEL[k].fmt(v as number)}</dd>
                                    </div>
                                    {showHinglish && SIGNAL_INDICATOR_HINGLISH[k] && (
                                        <p className="mt-0.5 text-[11px] leading-snug text-faint">{SIGNAL_INDICATOR_HINGLISH[k]}</p>
                                    )}
                                </div>
                            ))}
                        </dl>
                    ) : (
                        <p className="text-[13px] text-muted-foreground">Not reported for this run.</p>
                    )}
                </div>
                <div className="space-y-3 px-3 py-3 sm:px-4">
                    {r.sr_analysis && (
                        <div>
                            <div className="label mb-1">Levels</div>
                            <p className="text-[13px]">{r.sr_analysis.detail}</p>
                            <p className="num mt-0.5 text-[11px] text-muted-foreground">
                                S {fmtNumber(r.sr_analysis.support)} · R {fmtNumber(r.sr_analysis.resistance)}
                            </p>
                        </div>
                    )}
                    {sentiment?.label && (
                        <div>
                            <div className="label mb-1">News sentiment</div>
                            <p className="text-[13px]">
                                {sentiment.label}
                                {typeof sentiment.score === "number" && <span className="num text-muted-foreground"> ({sentiment.score.toFixed(2)})</span>}
                            </p>
                        </div>
                    )}
                    {r.win_rate && r.win_rate.samples > 0 && r.win_rate.rate != null && (
                        <div>
                            <div className="label mb-1">Past hit rate on this asset</div>
                            <p className="num text-[13px]">
                                {Math.round(r.win_rate.rate * (r.win_rate.rate <= 1 ? 100 : 1))}% over {r.win_rate.samples} graded signals
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {patterns.length > 0 && (
                <div className="px-3 py-3 sm:px-4">
                    <div className="label mb-2">Patterns detected</div>
                    <div className="flex flex-wrap gap-1.5">
                        {patterns.map((p) => (
                            <Badge key={p} tone="accent">
                                {p.replace(/_/g, " ")}
                            </Badge>
                        ))}
                    </div>
                </div>
            )}

            <p className="px-3 py-2.5 text-[11px] leading-snug text-faint sm:px-4">
                Model output from historical price, volume and news data. Levels are reference points for analysis, not orders; nothing here is investment advice.
            </p>
        </div>
    );
}
