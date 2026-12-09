/**
 * Forecast path builder: turns a single target price for a horizon into a candle-by-candle
 * scenario at a finer granularity — e.g. a 4h horizon drawn as sixteen 15m candles.
 *
 * Method (deterministic, explained in the UI):
 *  1. The total move is the engine's target (log space), clamped to ±2σ of the horizon so a
 *     weak target number can never draw an absurd path.
 *  2. Drift is front-loaded with a decay (0.9^t): moves usually start fast and flatten.
 *  3. Mean-reversion pull toward the step-timeframe EMA21 plus an RSI-extreme fade bend the
 *     path into realistic pullbacks instead of a straight line.
 *  4. Wicks use the recent median wick sizes of the step candles.
 *  5. A small deterministic per-step wiggle (±0.35σ, mean-zero) keeps weak-drift paths two-way
 *     (green and red candles) instead of a straight line; the endpoint correction removes its sum.
 *  6. The band is ±0.85σ cumulative (σ from step-bar log returns), widening with √t.
 * Nothing here claims the path will happen; it is the expected shape under current drift/vol.
 */
import { atr, ema, isNum, rsi } from "@/lib/ta/indicators";
import type { Candle } from "@/lib/market/types";

export interface ForecastCandle {
    time: number; // unix seconds, start of the forecast step
    open: number;
    high: number;
    low: number;
    close: number;
    bandLow: number;
    bandHigh: number;
    /** per-step confidence, fading with distance from now */
    confidence: number;
}

export interface ForecastPath {
    horizon: string;
    step: string;
    stepSeconds: number;
    steps: number;
    anchorPrice: number;
    targetPrice: number;
    /** total expected change over the horizon, % */
    driftPct: number;
    /** unix seconds when the last real (closed) step candle ended */
    basedOnTime: number;
    basedOnCandles: number;
    candles: ForecastCandle[];
    note: string;
}

const LADDER: { label: string; seconds: number }[] = [
    { label: "1m", seconds: 60 },
    { label: "5m", seconds: 300 },
    { label: "15m", seconds: 900 },
    { label: "30m", seconds: 1800 },
    { label: "1h", seconds: 3600 },
    { label: "4h", seconds: 14400 },
    { label: "1d", seconds: 86400 },
];

const HORIZON_SECONDS: Record<string, number> = {
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
    "1w": 604800,
};

/**
 * Pick the step granularity for a horizon: aim for ~16 steps using a supported interval,
 * at most 24 steps, at least 5 when the ladder allows. 4h → 15m ×16, 1h → 5m ×12, 1d → 1h ×24.
 */
/** Candle timeframes the user can select for the forecast graph (5m … 1d). */
export const FORECAST_STEPS = ["5m", "15m", "30m", "1h", "4h", "1d"] as const;
export type ForecastStepLabel = (typeof FORECAST_STEPS)[number];
/** Hard cap so a 1w horizon at 5m steps (2016 candles) can never be requested. */
export const MAX_FORECAST_STEPS = 96;

const STEP_SECONDS: Record<string, number> = Object.fromEntries(LADDER.map((l) => [l.label, l.seconds]));

/** Explicit plan for a user-chosen step: valid only if the step fits the horizon and the cap. */
export function planForStep(horizon: string, step: string): { step: string; stepSeconds: number; steps: number } | null {
    const total = HORIZON_SECONDS[horizon];
    const sec = STEP_SECONDS[step];
    if (!total || !sec || sec > total) return null;
    const steps = Math.round(total / sec);
    if (steps < 1 || steps > MAX_FORECAST_STEPS) return null;
    return { step, stepSeconds: sec, steps };
}

/** Selector options for a horizon: which steps are allowed, with the reason when not. */
export function forecastStepOptions(horizon: string): { step: string; enabled: boolean; steps: number | null; reason?: string }[] {
    const total = HORIZON_SECONDS[horizon];
    return FORECAST_STEPS.map((step) => {
        const plan = planForStep(horizon, step);
        if (plan) return { step, enabled: true, steps: plan.steps };
        const sec = STEP_SECONDS[step];
        const reason = !total || sec > total ? "longer than the horizon" : `would need ${Math.round(total / sec)} candles (max ${MAX_FORECAST_STEPS})`;
        return { step, enabled: false, steps: null, reason };
    });
}

export function forecastPlan(horizon: string): { step: string; stepSeconds: number; steps: number } | null {
    const total = HORIZON_SECONDS[horizon];
    if (!total) return null;
    const ideal = total / 16;
    let idx = LADDER.findIndex((l) => l.seconds >= ideal);
    if (idx < 0) idx = LADDER.length - 1;
    let steps = Math.round(total / LADDER[idx].seconds);
    while (steps > 24 && idx < LADDER.length - 1) {
        idx++;
        steps = Math.round(total / LADDER[idx].seconds);
    }
    while (steps < 8 && idx > 0) {
        const finerSteps = Math.round(total / LADDER[idx - 1].seconds);
        if (finerSteps > 24) break;
        idx--;
        steps = finerSteps;
    }
    return { step: LADDER[idx].label, stepSeconds: LADDER[idx].seconds, steps: Math.max(1, steps) };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const median = (xs: number[]): number => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Deterministic pseudo-random in [0,1) from an integer seed (stable for the same anchor price). */
function seeded(seed: number): () => number {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

export interface BuildForecastInput {
    horizon: string;
    /** closed step-timeframe candles, ascending; the caller drops the still-forming candle */
    stepCandles: Candle[];
    /** engine target price at the horizon end */
    targetPrice: number;
    /** engine confidence 0–100 at the horizon; per-step confidence fades from this */
    confidence: number;
    nowSec?: number;
    /** explicit step plan (user-selected candle timeframe); defaults to the auto plan */
    plan?: { step: string; stepSeconds: number; steps: number };
}

/** Returns null when there is not enough closed step history to draw an honest path. */
export function buildForecastPath(input: BuildForecastInput): ForecastPath | null {
    const { horizon, targetPrice, confidence } = input;
    const plan = input.plan ?? forecastPlan(horizon);
    if (!plan) return null;
    const candles = [...input.stepCandles].filter((c) => c.close > 0).sort((a, b) => a.time - b.time);
    const MIN_BARS = 90;
    if (candles.length < MIN_BARS) return null;

    const closes = candles.map((c) => c.close);
    const anchor = closes[closes.length - 1];
    if (!(anchor > 0) || !(targetPrice > 0)) return null;

    // Step volatility from log returns of the last 100 bars.
    const rets: number[] = [];
    for (let i = Math.max(1, closes.length - 100); i < closes.length; i++) {
        if (closes[i - 1] > 0) rets.push(Math.log(closes[i] / closes[i - 1]));
    }
    if (rets.length < 20) return null;
    const mean = rets.reduce((s, v) => s + v, 0) / rets.length;
    const sigmaStep = Math.sqrt(rets.reduce((s, v) => s + (v - mean) ** 2, 0) / rets.length);
    if (!(sigmaStep > 0)) return null;

    // Total drift (log space), clamped to ±2σ over the horizon and ±25% absolute.
    const horizonSigma = sigmaStep * Math.sqrt(plan.steps);
    const desiredLog = clamp(clamp(Math.log(targetPrice / anchor), -2 * horizonSigma, 2 * horizonSigma), -0.25, 0.25);
    const clampedTarget = anchor * Math.exp(desiredLog);

    // Damped drift weights: front-loaded, decay 0.9 per step.
    const DECAY = 0.9;
    const weights = Array.from({ length: plan.steps }, (_, t) => DECAY ** t);
    const wSum = weights.reduce((s, w) => s + w, 0);

    // Context from the step chart: EMA21 for reversion, RSI for extreme fades, ATR for wicks.
    const ema21Series = ema(closes, 21);
    const ema21 = ema21Series[ema21Series.length - 1];
    const rsiLast = rsi(closes, 14)[closes.length - 1];
    const atrSeries = atr(candles.map((c) => c.high), candles.map((c) => c.low), closes, 14);
    const atrLast = atrSeries[atrSeries.length - 1];
    const atrPct = isNum(atrLast) && anchor > 0 ? atrLast / anchor : sigmaStep;

    const recent = candles.slice(-20);
    const upWickPct = median(recent.map((c) => (c.high - Math.max(c.open, c.close)) / c.close).filter((v) => v >= 0));
    const downWickPct = median(recent.map((c) => (Math.min(c.open, c.close) - c.low) / c.close).filter((v) => v >= 0));

    const rnd = seeded(Math.round(anchor * 1000) + plan.steps * 7919);
    const baseConf = clamp(Number.isFinite(confidence) ? confidence : 50, 25, 90);
    const rsiFade = isNum(rsiLast) && rsiLast > 80 ? -0.3 : isNum(rsiLast) && rsiLast > 70 ? -0.15 : isNum(rsiLast) && rsiLast < 20 ? 0.3 : isNum(rsiLast) && rsiLast < 30 ? 0.15 : 0;

    const startTime = candles[candles.length - 1].time + plan.stepSeconds;
    // Raw path: damped drift + EMA21 reversion + RSI fade. Reversion/fade shape the journey
    // (pullback candles inside a trend) but must not override the engine's endpoint, so after
    // generating the raw closes we distribute the endpoint error linearly over the steps.
    const raw: { open: number; high: number; low: number; close: number; bandSigma: number }[] = [];
    let prev = anchor;
    for (let t = 0; t < plan.steps; t++) {
        const drift = (desiredLog * weights[t]) / wSum;
        const reversion = isNum(ema21) && ema21 > 0 ? clamp(-0.08 * Math.log(prev / ema21), -0.25 * sigmaStep, 0.25 * sigmaStep) : 0;
        const wiggle = (rnd() - 0.5) * 0.7 * sigmaStep;
        const mu = drift + reversion + rsiFade * sigmaStep + wiggle;
        const close = prev * Math.exp(mu);
        const wickScale = 0.75 + 0.5 * rnd();
        const high = Math.max(prev, close) * (1 + Math.max(upWickPct, atrPct * 0.15) * wickScale);
        const low = Math.min(prev, close) * (1 - Math.max(downWickPct, atrPct * 0.15) * wickScale);
        raw.push({
            open: prev,
            high: Math.max(high, prev, close),
            low: Math.min(low, prev, close),
            close,
            bandSigma: 0.85 * sigmaStep * Math.sqrt(t + 1),
        });
        prev = close;
    }
    const achievedLog = Math.log(raw[raw.length - 1].close / anchor);
    const corrPerStep = (desiredLog - achievedLog) / plan.steps;
    const out: ForecastCandle[] = raw.map((c, t) => {
        const f = Math.exp(corrPerStep * (t + 1));
        const close = c.close * f;
        const open = t === 0 ? anchor : raw[t - 1].close * Math.exp(corrPerStep * t);
        return {
            time: startTime + t * plan.stepSeconds,
            open,
            high: Math.max(c.high * f, open, close),
            low: Math.min(c.low * f, open, close),
            close,
            bandLow: close * Math.exp(-c.bandSigma),
            bandHigh: close * Math.exp(c.bandSigma),
            confidence: Math.round(clamp(baseConf * Math.exp(-t / (plan.steps * 0.8)), 20, 92) * 10) / 10,
        };
    });

    return {
        horizon,
        step: plan.step,
        stepSeconds: plan.stepSeconds,
        steps: plan.steps,
        anchorPrice: anchor,
        targetPrice: clampedTarget,
        driftPct: ((clampedTarget - anchor) / anchor) * 100,
        basedOnTime: candles[candles.length - 1].time + plan.stepSeconds,
        basedOnCandles: candles.length,
        candles: out,
        note: `Scenario path: ${plan.steps} × ${plan.step} candles after the last closed ${plan.step} bar. Drift follows the model target (clamped to ±2σ), damped over time, with EMA21 pullback and RSI-extreme fade. Band ≈ ±1σ typical range and widens with horizon.`,
    };
}
