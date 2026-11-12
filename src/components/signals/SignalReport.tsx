import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { fmtAgo, fmtNumber, fmtPct, fmtPrice } from "@/lib/format";
import type { SignalResult, SignalSide } from "@/lib/market/signal";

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

function voteOf(m: Record<string, unknown> | null | undefined): { side: SignalSide; conf: number | null; note?: string } | null {
    if (!m) return null;
    const raw = m.signal ?? m.trend ?? m.prediction ?? m.label ?? m.bullish_signal ?? m.direction;
    let side: SignalSide = "HOLD";
    if (typeof raw === "number") side = raw > 0.1 ? "BUY" : raw < -0.1 ? "SELL" : "HOLD";
    else if (typeof raw === "boolean") side = raw ? "BUY" : "SELL";
    else {
        const s = String(raw ?? "").toUpperCase();
        side = /BUY|UP|BULL|BOUNCE|SUPPORT/.test(s) ? "BUY" : /SELL|DOWN|BEAR|BREAKDOWN|RESIST/.test(s) ? "SELL" : "HOLD";
    }
    const conf = typeof m.confidence === "number" ? (m.confidence <= 1 ? m.confidence * 100 : m.confidence) : null;
    const note = typeof m.detail === "string" ? m.detail : typeof m.pattern === "string" ? m.pattern : typeof m.signal === "string" ? m.signal : undefined;
    return { side, conf, note };
}

const MODEL_LABEL: Record<string, string> = {
    technical_ensemble: "Technical ensemble",
    random_forest: "Gradient-boosted trees",
    lstm: "LSTM sequence model",
    support_resistance: "Support / resistance",
    volume_profile: "Volume profile",
    sentiment: "News sentiment",
    cnn_pattern: "Chart-pattern CNN",
    python_visual: "Python engine (OpenCV/LSTM/XGB)",
};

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
    const type = r.type;
    const side = r.signal;
    const models = Object.entries(r.models ?? {}).filter(([, v]) => v);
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
                        {r.timeframe} horizon · {r.market_regime ?? "—"} regime · {r.confluence ?? "—"} confluence
                        {r.prediction_time ? ` · ${fmtAgo(r.prediction_time)}` : ""}
                    </div>
                </div>
                <div className="w-full @md:ml-auto @md:w-56">
                    <div className="label mb-1">Model confidence</div>
                    <ConfidenceBar value={r.confidence} side={side} />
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

            {models.length > 0 && (
                <div className="px-3 py-3 sm:px-4">
                    <div className="label mb-2">Model votes</div>
                    <ul className="grid gap-x-6 gap-y-1.5 @lg:grid-cols-2">
                        {models.map(([k, v]) => {
                            const vote = voteOf(v as Record<string, unknown>);
                            if (!vote) return null;
                            return (
                                <li key={k} className="flex items-center gap-2 text-[13px]">
                                    <SideBadge side={vote.side} size="sm" />
                                    <span className="truncate">{MODEL_LABEL[k] ?? k.replace(/_/g, " ")}</span>
                                    {vote.conf != null && <span className="num ml-auto text-[11px] text-muted-foreground">{Math.round(vote.conf)}%</span>}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <div className="grid gap-0 divide-y @lg:grid-cols-2 @lg:divide-x @lg:divide-y-0">
                <div className="px-3 py-3 sm:px-4">
                    <div className="label mb-2">Indicators</div>
                    {indicators.length ? (
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                            {indicators.map(([k, v]) => (
                                <div key={k} className="flex items-baseline justify-between gap-2 text-[13px]">
                                    <dt className="text-muted-foreground">{IND_LABEL[k].label}</dt>
                                    <dd className="num">{IND_LABEL[k].fmt(v as number)}</dd>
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
