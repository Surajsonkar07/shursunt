import type { AssetType } from "./types";

export type SignalSide = "BUY" | "SELL" | "HOLD";

/** Full response of POST /api/predict (the TypeScript confluence engine). */
export interface SignalResult {
    id?: string;
    asset: string;
    type: AssetType;
    timeframe: string;
    current_price: number;
    predicted_price: number;
    prediction_change_percent: number;
    signal: SignalSide;
    confidence: number;
    stop_loss: number;
    take_profit?: number;
    risk_reward_ratio?: number;
    market_regime?: string;
    prediction_time?: string;
    predicted_time?: string;
    confluence?: string;
    mtf_status?: string;
    regime_filter?: string;
    models?: Record<string, Record<string, unknown> | null> | null;
    win_rate?: { rate: number | null; samples: number; correction_applied?: number };
    sr_analysis?: { signal: string; detail: string; support: number; resistance: number };
    sentiment?: { label: string; score: number; source?: string };
    patterns?: string[];
    candlestick_patterns?: { name: string; type: string; strength: number }[];
    indicators?: Record<string, number | string | null | undefined>;
    visual_patterns?: string[];
    /** One entry per model, exactly as the engine counted it. */
    model_votes?: { id: string; label: string; direction: number; side: SignalSide; confidence: number | null; detail?: string }[];
    vote_summary?: { agree: number; oppose: number; neutral: number; total: number; level: string; bonus: number; summary: string };
    downgrade_reason?: string | null;
}

/** A row in the signal history list (DB row or a locally kept run). */
export interface SignalRow {
    id: string;
    symbol: string;
    type: AssetType;
    signal: SignalSide;
    confidence: number;
    current_price: number;
    predicted_price: number;
    change_pct: number;
    stop_loss?: number;
    take_profit?: number;
    timeframe: string;
    created_at: string;
    valid_till?: string;
    confluence?: string;
    regime?: string;
    outcome?: string | null;
    source: "saved" | "session";
    detail?: SignalResult;
}

export function normaliseSide(v: unknown): SignalSide {
    const s = String(v ?? "").toUpperCase();
    if (s === "BUY" || s === "UP" || s === "BULLISH") return "BUY";
    if (s === "SELL" || s === "DOWN" || s === "BEARISH") return "SELL";
    return "HOLD";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowFromDb(p: any, type: AssetType): SignalRow {
    const symbol = String(type === "stock" ? p.stock_name ?? p.name : p.coin ?? p.coin_name ?? p.name ?? "").toUpperCase();
    const current = Number(p.current_price) || 0;
    const predicted = Number(p.predicted_price) || current;
    return {
        id: String(p.id),
        symbol,
        type,
        signal: normaliseSide(p.signal ?? p.trend),
        confidence: Number(p.confidence ?? p.accuracy_percent) || 0,
        current_price: current,
        predicted_price: predicted,
        change_pct: Number(p.prediction_change_percent ?? (current ? ((predicted - current) / current) * 100 : 0)),
        stop_loss: Number(p.stop_loss_price ?? p.stop_loss) || undefined,
        timeframe: p.timeframe ?? "4h",
        created_at: p.created_at,
        valid_till: p.predicted_time_ist ?? p.prediction_valid_till_ist ?? p.predicted_time ?? undefined,
        confluence: p.confluence ?? undefined,
        regime: p.market_regime ?? undefined,
        outcome: p.outcome ?? null,
        source: "saved",
    };
}

export function rowFromResult(r: SignalResult, symbol: string): SignalRow {
    return {
        id: r.id ?? `session-${symbol}-${Date.now()}`,
        symbol: symbol.toUpperCase(),
        type: r.type,
        signal: normaliseSide(r.signal),
        confidence: Number(r.confidence) || 0,
        current_price: r.current_price,
        predicted_price: r.predicted_price,
        change_pct: r.prediction_change_percent,
        stop_loss: r.stop_loss,
        take_profit: r.take_profit,
        timeframe: r.timeframe,
        created_at: r.prediction_time ?? new Date().toISOString(),
        valid_till: r.predicted_time,
        confluence: r.confluence,
        regime: r.market_regime,
        source: r.id ? "saved" : "session",
        detail: r,
    };
}

export const TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h", "1d", "1w"] as const;
