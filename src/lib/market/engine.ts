import "server-only";

/**
 * Client for the Python AI engine in `ai_engine/` (FastAPI, `python ai_engine/main.py`).
 * The engine trains LSTM + XGBoost and runs OpenCV chart-pattern analysis per request,
 * so calls are slow (often 20–60 s). Everything here fails soft: callers get `null`
 * plus a reason and keep working with the in-process TypeScript models.
 */

export const AI_ENGINE_URL = (process.env.AI_ENGINE_URL || "http://localhost:8000").replace(/\/$/, "");
const PREDICT_TIMEOUT_MS = Number(process.env.AI_ENGINE_TIMEOUT_MS || 45000);

export interface EnginePrediction {
    pair: string;
    prediction: "Buy" | "Sell" | "Hold";
    current_price: number;
    target_price: number;
    confidence: number; // 0..1
    stop_loss: number;
    take_profit: number;
    risk_reward_ratio: number;
    visual_patterns: string[];
    visual_momentum: number;
    sr_levels?: number[];
    models?: {
        lstm?: { direction: number; confidence: number };
        xgboost?: { direction: number; confidence: number };
        visual?: { momentum: number };
        ensemble_score?: number;
    };
    indicators?: { rsi: number; macd_diff: number; above_ema: boolean; adx: number };
    timestamp?: string;
}

export async function pingEngine(timeoutMs = 1500): Promise<{ online: boolean; detail?: string }> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(`${AI_ENGINE_URL}/`, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) return { online: false, detail: `HTTP ${res.status}` };
        const body = await res.json().catch(() => ({}));
        return { online: true, detail: body?.status ?? "online" };
    } catch (e) {
        const msg = (e as Error).name === "AbortError" ? "no response" : (e as Error).message;
        return { online: false, detail: msg };
    } finally {
        clearTimeout(t);
    }
}

export async function enginePredict(
    pair: string,
    timeframe: string,
    timeoutMs = PREDICT_TIMEOUT_MS,
): Promise<{ result: EnginePrediction | null; error?: string }> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(`${AI_ENGINE_URL}/predict`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pair, timeframe }),
            signal: ctrl.signal,
            cache: "no-store",
        });
        if (!res.ok) {
            const detail = await res.text().catch(() => "");
            return { result: null, error: `Engine returned ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}` };
        }
        return { result: (await res.json()) as EnginePrediction };
    } catch (e) {
        const aborted = (e as Error).name === "AbortError";
        return {
            result: null,
            error: aborted ? `Engine did not answer within ${Math.round(timeoutMs / 1000)} s` : `Engine unreachable at ${AI_ENGINE_URL}`,
        };
    } finally {
        clearTimeout(t);
    }
}
