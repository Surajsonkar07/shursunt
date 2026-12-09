import { test, expect } from "@playwright/test";
import { runSignalsBacktest } from "../src/lib/ml/backtest";
import type { MarketData } from "../src/lib/ml/features";

/** Deterministic random walk with drift (same generator style as ta.spec). */
function market(n: number, drift: number, seed = 7, start = 100): MarketData {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5) * 2;
    const close: number[] = [], high: number[] = [], low: number[] = [], volume: number[] = [], open: number[] = [];
    let price = start;
    for (let i = 0; i < n; i++) {
        const o = price;
        const c = Math.max(0.01, o * (1 + drift + rnd() * 0.008));
        open.push(o);
        close.push(c);
        high.push(Math.max(o, c) * (1 + Math.abs(rnd()) * 0.003));
        low.push(Math.min(o, c) * (1 - Math.abs(rnd()) * 0.003));
        volume.push(1000 + Math.abs(rnd()) * 500);
        price = c;
    }
    return { close, high, low, volume, open };
}

test.describe("signals walk-forward backtest", () => {
    test("in a persistent uptrend, BUY calls dominate and beat the baseline", () => {
        const bt = runSignalsBacktest(market(400, 0.004, 11), "4h");
        expect(bt).not.toBeNull();
        expect(bt!.barsTested).toBeGreaterThan(100);
        expect(bt!.buy.signals).toBeGreaterThan(bt!.sell.signals);
        expect(bt!.buy.hitRate).toBeGreaterThan(55);
        expect(bt!.baselineUpRate!).toBeGreaterThan(60);
        expect(bt!.buy.avgReturnPct!).toBeGreaterThan(0);
    });

    test("in a persistent downtrend, SELL calls dominate", () => {
        const bt = runSignalsBacktest(market(400, -0.004, 21), "4h");
        expect(bt).not.toBeNull();
        expect(bt!.sell.signals).toBeGreaterThan(bt!.buy.signals);
        expect(bt!.sell.hitRate).toBeGreaterThan(55);
        expect(bt!.sell.avgReturnPct!).toBeLessThan(0);
        expect(bt!.baselineUpRate!).toBeLessThan(40);
    });

    test("flat noise stays near a coin flip overall", () => {
        const bt = runSignalsBacktest(market(400, 0, 31), "4h");
        expect(bt).not.toBeNull();
        expect(bt!.baselineUpRate!).toBeGreaterThan(35);
        expect(bt!.baselineUpRate!).toBeLessThan(65);
        for (const m of bt!.perModel) {
            if (m.hitRate != null && m.signals >= 30) {
                expect(m.hitRate).toBeGreaterThan(30);
                expect(m.hitRate).toBeLessThan(75);
            }
        }
    });

    test("no look-ahead: truncating the series cannot change earlier evaluations", () => {
        const full = market(400, 0.002, 41);
        const a = runSignalsBacktest(full, "4h")!;
        const cut = 300;
        const b = runSignalsBacktest(
            { close: full.close.slice(0, cut), high: full.high.slice(0, cut), low: full.low.slice(0, cut), volume: full.volume.slice(0, cut), open: (full.open ?? full.close).slice(0, cut) },
            "4h",
        )!;
        // Compare by bar index on the overlap (the two runs start their windows at
        // different bars, but a given bar's evaluation must never depend on later bars).
        const aByIndex = new Map(a.evaluations.map((e) => [e.index, e]));
        let compared = 0;
        for (const eb of b.evaluations) {
            const ea = aByIndex.get(eb.index);
            if (!ea) continue;
            compared++;
            expect(eb.side).toBe(ea.side);
            expect(eb.forwardPct).toBeCloseTo(ea.forwardPct, 6);
            expect(eb.confidence).toBeCloseTo(ea.confidence, 6);
        }
        expect(compared).toBeGreaterThan(100);
    });

    test("calibration buckets account for every directional signal exactly once", () => {
        const bt = runSignalsBacktest(market(400, 0.001, 51), "1d")!;
        const bucketed = bt.calibration.reduce((s, c) => s + c.signals, 0);
        expect(bucketed).toBe(bt.buy.signals + bt.sell.signals);
        expect(bt.evaluations.length).toBe(bt.barsTested);
    });

    test("too little history returns null, not fabricated numbers", () => {
        expect(runSignalsBacktest(market(50, 0.004, 61), "4h")).toBeNull();
        expect(runSignalsBacktest(market(95, 0.004, 61), "4h")).not.toBeNull();
    });
});
