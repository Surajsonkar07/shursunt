import { test, expect } from "@playwright/test";
import { runSignalsBacktest, calibrateConfidence } from "../src/lib/ml/backtest";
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

test.describe("round-2 accuracy features (costs, regimes, learned weights, calibration)", () => {
    test("net stats subtract the assumed round-trip cost (crypto 0.10%, stock 0.20%)", () => {
        const crypto = runSignalsBacktest(market(400, 0.002, 71), "4h", "crypto")!;
        expect(crypto.costPct).toBe(0.1);
        if (crypto.buy.signals > 0) {
            expect(crypto.buy.netHitRate!).toBeLessThanOrEqual(crypto.buy.hitRate!);
            // BUY net avg = gross avg forward return − cost (exact by construction).
            expect(crypto.buy.netAvgReturnPct!).toBeCloseTo(crypto.buy.avgReturnPct! - 0.1, 6);
        }
        const stock = runSignalsBacktest(market(400, 0.002, 71), "1d", "stock")!;
        expect(stock.costPct).toBe(0.2);
    });

    test("regime stats partition every directional signal exactly once", () => {
        const bt = runSignalsBacktest(market(400, 0.001, 81), "4h")!;
        const total = bt.regimeStats.trending.signals + bt.regimeStats.ranging.signals + bt.regimeStats.choppy.signals;
        expect(total).toBe(bt.buy.signals + bt.sell.signals);
    });

    test("weight learning: split-half invariants hold, learned weights only trusted when they win", () => {
        const bt = runSignalsBacktest(market(400, 0.002, 91), "4h")!;
        const wl = bt.weightLearning;
        expect(wl.secondHalf.bars).toBe(bt.barsTested - Math.floor(bt.barsTested / 2));
        const fixedSum = Object.values(wl.fixedWeights).reduce((s, v) => s + v, 0);
        const learnedSum = Object.values(wl.learnedWeights).reduce((s, v) => s + v, 0);
        expect(fixedSum).toBeCloseTo(0.63, 6);
        expect(learnedSum).toBeCloseTo(0.63, 6);
        for (const f of Object.values(wl.factors)) {
            expect(f).toBeGreaterThanOrEqual(0.3);
            expect(f).toBeLessThanOrEqual(2.5);
        }
        if (wl.applied) {
            expect(wl.secondHalf.learned.hitRate!).toBeGreaterThanOrEqual(wl.secondHalf.fixed.hitRate! + 1);
            expect(wl.secondHalf.learned.signals).toBeGreaterThanOrEqual(20);
        }
        // Every evaluation carries the raw per-model directions + ADX for the split-half replay.
        for (const e of bt.evaluations) {
            expect(Object.keys(e.dirs).sort()).toEqual(["sequence", "support_resistance", "technical_ensemble", "volume_profile"]);
            expect(Number.isFinite(e.adx)).toBe(true);
        }
    });

    test("calibrateConfidence shrinks bucket hit rates toward 50% by sample size", () => {
        const cal = [
            { bucket: "<50", min: 0, max: 50, signals: 100, hitRate: 45 },
            { bucket: "50–60", min: 50, max: 60, signals: 100, hitRate: 80 },
            { bucket: "60–70", min: 60, max: 70, signals: 10, hitRate: 90 },
        ];
        // conf 55 → bucket 80% with n=100: 50 + 30 * 100/130 ≈ 73.1
        expect(calibrateConfidence(55, cal)).toBeCloseTo(73.1, 1);
        // conf 65 → bucket 90% with n=10: heavy shrink → 50 + 40 * 10/40 = 60
        expect(calibrateConfidence(65, cal)).toBeCloseTo(60, 1);
        expect(calibrateConfidence(55, [])).toBeNull();
        expect(calibrateConfidence(55, [{ min: 0, max: 100, signals: 0, hitRate: null }])).toBeNull();
    });
});
