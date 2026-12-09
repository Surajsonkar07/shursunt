import { test, expect } from "@playwright/test";
import { buildForecastPath, forecastPlan, forecastStepOptions, planForStep, FORECAST_STEPS } from "../src/lib/ml/forecast";
import { isFormingBar } from "../src/lib/market/candleUtils";
import type { Candle } from "../src/lib/market/types";

/** Deterministic random walk ending at a known price; step bars are `stepSec` apart. */
function stepBars(n: number, stepSec: number, drift: number, seed = 9, start = 50_000): Candle[] {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5) * 2;
    const out: Candle[] = [];
    let price = start;
    const t0 = 1_700_000_000;
    for (let i = 0; i < n; i++) {
        const open = price;
        const close = Math.max(0.01, open * (1 + drift + rnd() * 0.004));
        out.push({
            time: t0 + i * stepSec,
            open,
            high: Math.max(open, close) * 1.0012,
            low: Math.min(open, close) * 0.9988,
            close,
            volume: 1000,
        });
        price = close;
    }
    return out;
}

test.describe("forecast plan (horizon → step granularity)", () => {
    test("4h horizon is drawn as sixteen 15m candles", () => {
        expect(forecastPlan("4h")).toEqual({ step: "15m", stepSeconds: 900, steps: 16 });
    });

    test("other horizons stay near sixteen steps and within the 24-step cap", () => {
        expect(forecastPlan("1h")).toEqual({ step: "5m", stepSeconds: 300, steps: 12 });
        expect(forecastPlan("1d")!.steps).toBe(24);
        expect(forecastPlan("1d")!.step).toBe("1h");
        expect(forecastPlan("15m")).toEqual({ step: "1m", stepSeconds: 60, steps: 15 });
        expect(forecastPlan("5m")!.steps).toBe(5);
        expect(forecastPlan("1w")!.steps).toBeLessThanOrEqual(24);
        expect(forecastPlan("bogus")).toBeNull();
    });
});

test.describe("forecast path builder", () => {
    test("4h path: 16 chained 15m candles, valid OHLC, widening band, ends near target", () => {
        const bars = stepBars(300, 900, 0.0004);
        const anchor = bars[bars.length - 1].close;
        const target = anchor * 1.01;
        const f = buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: target, confidence: 70 });
        expect(f).not.toBeNull();
        expect(f!.candles).toHaveLength(16);
        expect(f!.step).toBe("15m");
        expect(f!.candles[0].open).toBeCloseTo(anchor, 8);
        for (let i = 0; i < f!.candles.length; i++) {
            const c = f!.candles[i];
            expect(c.time).toBe(bars[bars.length - 1].time + 900 * (i + 1));
            expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
            expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
            expect(c.bandLow).toBeLessThanOrEqual(c.close);
            expect(c.close).toBeLessThanOrEqual(c.bandHigh);
            if (i > 0) expect(c.open).toBeCloseTo(f!.candles[i - 1].close, 8);
        }
        // Band widens with distance from now.
        const width = (i: number) => f!.candles[i].bandHigh - f!.candles[i].bandLow;
        expect(width(15)).toBeGreaterThan(width(0));
        // Confidence fades along the path.
        expect(f!.candles[15].confidence).toBeLessThan(f!.candles[0].confidence);
        // Ends exactly at the (clamped) target — reversion shapes the path, never the endpoint.
        expect(f!.driftPct).toBeGreaterThan(0);
        expect(Math.abs(f!.candles[15].close - f!.targetPrice)).toBeLessThan(f!.targetPrice * 0.0001);
    });

    test("a HOLD target (price = anchor) stays near flat and inside its band", () => {
        const bars = stepBars(300, 900, 0.0002);
        const anchor = bars[bars.length - 1].close;
        const f = buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: anchor, confidence: 40 });
        expect(f).not.toBeNull();
        expect(Math.abs(f!.driftPct)).toBeLessThan(0.5);
        // Weak drift → two-way candles, not sixteen identical bodies.
        const green = f!.candles.filter((c) => c.close >= c.open).length;
        expect(green).toBeGreaterThan(0);
        expect(green).toBeLessThan(f!.candles.length);
        for (const c of f!.candles) {
            expect(c.close).toBeGreaterThanOrEqual(c.bandLow);
            expect(c.close).toBeLessThanOrEqual(c.bandHigh);
        }
    });

    test("extreme targets are clamped to ±2σ, never drawn verbatim", () => {
        const bars = stepBars(300, 900, 0);
        const anchor = bars[bars.length - 1].close;
        const f = buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: anchor * 3, confidence: 80 });
        expect(f).not.toBeNull();
        expect(f!.driftPct).toBeLessThan(25);
        expect(f!.targetPrice).toBeLessThan(anchor * 1.1);
    });

    test("strong mean-reversion (price far above EMA21) cannot flip the endpoint against the target", () => {
        const bars = stepBars(300, 900, 0.004); // persistent rise: price sits well above EMA21
        const anchor = bars[bars.length - 1].close;
        const f = buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: anchor * 1.005, confidence: 65 });
        expect(f).not.toBeNull();
        expect(f!.candles[15].close).toBeCloseTo(f!.targetPrice, 4);
        expect(f!.candles[15].close).toBeGreaterThan(anchor);
    });

    test("too little closed history returns null instead of a fake graph", () => {
        const bars = stepBars(40, 900, 0.001);
        expect(buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: bars.at(-1)!.close, confidence: 60 })).toBeNull();
    });
});

test.describe("forming-candle handling", () => {
    test("the still-forming last bar is forming; older bars are not", () => {
        const now = 1_700_100_000; // aligned to a 15m boundary for the synthetic bars below
        const start = now - 900 * 10;
        expect(isFormingBar(start + 900 * 10 - 1, "15m", "crypto", now)).toBe(true);
        expect(isFormingBar(start, "15m", "crypto", now)).toBe(false);
        const bars = stepBars(12, 900, 0);
        const shifted = bars.map((b, i) => ({ ...b, time: start + i * 900 }));
        // Drop uses the real clock, so freeze via isFormingBar inputs instead of drop here:
        expect(isFormingBar(shifted[shifted.length - 1].time, "15m", "crypto", now)).toBe(true);
    });

    test("dropFormingCandle keeps closed bars for stocks daily after the 15:30 IST close", () => {
        // 2026-12-09 10:30 UTC = 16:00 IST (after close): today's daily bar is complete.
        const barTime = Math.floor(Date.UTC(2026, 11, 9, 0, 0, 0) / 1000); // Yahoo daily timestamp style
        const afterClose = Math.floor(Date.UTC(2026, 11, 9, 10, 30, 0) / 1000);
        expect(isFormingBar(barTime, "1d", "stock", afterClose)).toBe(false);
        // 2026-12-09 06:00 UTC = 11:30 IST (market open): today's bar is still forming.
        const duringSession = Math.floor(Date.UTC(2026, 11, 9, 6, 0, 0) / 1000);
        expect(isFormingBar(barTime, "1d", "stock", duringSession)).toBe(true);
        // dropFormingCandle is a thin slice over isFormingBar with the real clock;
        // the pure checks above pin the session logic deterministically.
    });
});

test.describe("user-selected forecast candle timeframe (5m–1d)", () => {
    test("selector range is exactly 5m to 1d", () => {
        expect(FORECAST_STEPS[0]).toBe("5m");
        expect(FORECAST_STEPS[FORECAST_STEPS.length - 1]).toBe("1d");
        expect(FORECAST_STEPS).toEqual(["5m", "15m", "30m", "1h", "4h", "1d"]);
    });

    test("planForStep: steps must fit the horizon and stay under the 96-candle cap", () => {
        expect(planForStep("4h", "5m")).toEqual({ step: "5m", stepSeconds: 300, steps: 48 });
        expect(planForStep("4h", "15m")!.steps).toBe(16);
        expect(planForStep("4h", "4h")!.steps).toBe(1);
        expect(planForStep("4h", "1d")).toBeNull(); // step longer than horizon
        expect(planForStep("1d", "5m")).toBeNull(); // 288 candles > cap
        expect(planForStep("1d", "15m")!.steps).toBe(96);
        expect(planForStep("1w", "1d")!.steps).toBe(7);
        expect(planForStep("1w", "1h")).toBeNull(); // 168 > cap
        expect(planForStep("bogus", "5m")).toBeNull();
        expect(planForStep("4h", "bogus")).toBeNull();
    });

    test("options for a 4h horizon enable 5m…4h and explain why 1d is out", () => {
        const opts = forecastStepOptions("4h");
        expect(opts.filter((o) => o.enabled).map((o) => o.step)).toEqual(["5m", "15m", "30m", "1h", "4h"]);
        const day = opts.find((o) => o.step === "1d")!;
        expect(day.enabled).toBe(false);
        expect(day.reason).toContain("horizon");
        const dayOpts = forecastStepOptions("1d");
        expect(dayOpts.find((o) => o.step === "5m")!.enabled).toBe(false);
        expect(dayOpts.find((o) => o.step === "5m")!.reason).toContain("96");
    });

    test("explicit 5m plan for a 4h horizon draws 48 chained candles ending on target", () => {
        const bars = stepBars(300, 300, 0.0003);
        const anchor = bars[bars.length - 1].close;
        const plan = planForStep("4h", "5m")!;
        const f = buildForecastPath({ horizon: "4h", stepCandles: bars, targetPrice: anchor * 1.008, confidence: 60, plan });
        expect(f).not.toBeNull();
        expect(f!.candles).toHaveLength(48);
        expect(f!.step).toBe("5m");
        for (let i = 1; i < f!.candles.length; i++) {
            expect(f!.candles[i].time - f!.candles[i - 1].time).toBe(300);
            expect(f!.candles[i].open).toBeCloseTo(f!.candles[i - 1].close, 8);
        }
        expect(f!.candles[47].close).toBeCloseTo(f!.targetPrice, 4);
        // Window covers exactly the horizon: last candle ends 4h after the anchor bar's end.
        expect(f!.candles[47].time + 300 - (bars[bars.length - 1].time + 300)).toBe(4 * 3600);
    });
});

test.describe("forecast API (live)", () => {
    test("GET /api/forecast rebuilds the path at the selected candle size without re-running analysis", async ({}, testInfo) => {
        const base = testInfo.project.use.baseURL!;
        const res = await fetch(`${base}/api/forecast?symbol=BTC&type=crypto&horizon=4h&step=5m&targetPrice=50000&confidence=60`);
        expect(res.status).toBe(200);
        const json = (await res.json()) as { success: boolean; forecast: { step: string; steps: number; candles: unknown[] } | null };
        expect(json.success).toBe(true);
        expect(json.forecast).not.toBeNull();
        expect(json.forecast!.step).toBe("5m");
        expect(json.forecast!.candles).toHaveLength(48);
    });

    test("GET /api/forecast rejects a step longer than the horizon", async ({}, testInfo) => {
        const base = testInfo.project.use.baseURL!;
        const res = await fetch(`${base}/api/forecast?symbol=BTC&type=crypto&horizon=4h&step=1d&targetPrice=50000&confidence=60`);
        expect(res.status).toBe(400);
    });
});
