import "server-only";
import { getCandles, dropFormingCandle } from "./candles";
import { buildForecastPath, forecastPlan, planForStep, type ForecastPath } from "@/lib/ml/forecast";
import type { AssetType, Candle } from "./types";

export interface ForecastStepFetch {
    plan: { step: string; stepSeconds: number; steps: number } | null;
    candles: Candle[];
}

const stepCache = new Map<string, { at: number; candles: Candle[] }>();

/** Closed candles at a given step timeframe (cached; shared by /api/predict and /api/forecast). */
export async function fetchStepCandles(symbol: string, type: AssetType, step: string, stepSeconds: number): Promise<Candle[]> {
    const key = `${type}:${symbol}:${step}`;
    const ttl = stepSeconds <= 900 ? 15_000 : 30_000;
    const hit = stepCache.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.candles;
    const set = await getCandles(symbol, type, step);
    const candles = dropFormingCandle(set.candles, step, type);
    stepCache.set(key, { at: Date.now(), candles });
    return candles;
}

/** Auto-plan step candles, fetched in parallel with the main prediction data. */
export async function fetchAutoForecastStep(symbol: string, type: AssetType, horizon: string): Promise<ForecastStepFetch> {
    const plan = forecastPlan(horizon);
    if (!plan) return { plan: null, candles: [] };
    return { plan, candles: await fetchStepCandles(symbol, type, plan.step, plan.stepSeconds) };
}

/** Build a forecast path from already-fetched step candles (auto or explicit plan). */
export function buildForecastFromStep(
    horizon: string,
    fetched: ForecastStepFetch,
    targetPrice: number,
    confidence: number,
): { forecast: ForecastPath | null; unavailable?: string } {
    const { plan, candles } = fetched;
    if (!plan) return { forecast: null, unavailable: `No forecast granularity defined for horizon ${horizon}.` };
    const forecast = buildForecastPath({ horizon, stepCandles: candles, targetPrice, confidence, plan });
    if (!forecast) {
        return { forecast: null, unavailable: `Only ${candles.length} closed ${plan.step} candles available — at least 90 are needed to draw the ${horizon} forecast path.` };
    }
    return { forecast };
}

/**
 * Strict forecast for a user-selected candle timeframe (used by GET /api/forecast when the
 * user changes the selector — only the path is rebuilt, the analysis is not re-run).
 * Returns null plan when the step cannot cover the horizon within the candle cap.
 */
export async function getStrictForecastPath(args: {
    symbol: string;
    type: AssetType;
    horizon: string;
    step: string;
    targetPrice: number;
    confidence: number;
}): Promise<{ forecast: ForecastPath | null; unavailable?: string }> {
    const plan = planForStep(args.horizon, args.step);
    if (!plan) return { forecast: null, unavailable: `Step ${args.step} cannot draw a ${args.horizon} horizon (step must be ≤ horizon and ≤ 96 candles).` };
    try {
        const candles = await fetchStepCandles(args.symbol, args.type, plan.step, plan.stepSeconds);
        return buildForecastFromStep(args.horizon, { plan, candles }, args.targetPrice, args.confidence);
    } catch (e) {
        return { forecast: null, unavailable: `Forecast candles unavailable: ${(e as Error).message}` };
    }
}
