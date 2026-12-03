import { test, expect } from "@playwright/test";
import { ema, rsi, macd, bollinger, atr, correlation, beta, supertrend, pivots } from "../src/lib/ta/indicators";
import { analyse, type Bar } from "../src/lib/ta/expert";
import { evaluateTradeRules, summarizeNewsSentiment } from "../src/lib/ta/ruleChecks";
import { buildTradePlaybook, CONCEPT_HINGLISH } from "../src/lib/ta/hinglishGuide";
import { lean, makeVote, tallyVotes } from "../src/lib/ml/confluence";

/** Deterministic pseudo-random walk with a drift, so these tests never depend on the network. */
function series(n: number, drift: number, seed = 7, start = 100): Bar[] {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5) * 2;
    const out: Bar[] = [];
    let price = start;
    for (let i = 0; i < n; i++) {
        const open = price;
        const close = Math.max(0.01, open * (1 + drift + rnd() * 0.012));
        const high = Math.max(open, close) * (1 + Math.abs(rnd()) * 0.004);
        const low = Math.min(open, close) * (1 - Math.abs(rnd()) * 0.004);
        out.push({ time: 1_700_000_000 + i * 14_400, open, high, low, close, volume: 1000 + Math.abs(rnd()) * 500 });
        price = close;
    }
    return out;
}

test.describe("indicator maths", () => {
    test("EMA of a constant is that constant; EMA 9 reacts faster than EMA 21", () => {
        expect(ema(new Array(50).fill(5), 9).at(-1)).toBeCloseTo(5, 10);
        const up = Array.from({ length: 80 }, (_, i) => 100 + i);
        expect(ema(up, 9).at(-1)!).toBeGreaterThan(ema(up, 21).at(-1)!);
        expect(ema([1, 2, 3], 9).every(Number.isNaN)).toBe(true);
    });

    test("EMA matches a hand calculation", () => {
        // period 3: seed = mean(1,2,3) = 2; k = 0.5, so 4*0.5 + 2*0.5 = 3, then 5*0.5 + 3*0.5 = 4
        expect(ema([1, 2, 3, 4, 5], 3)).toEqual([NaN, NaN, 2, 3, 4]);
    });

    test("RSI is 100 on a straight rise, 0 on a straight fall, about 50 on noise", () => {
        expect(rsi(Array.from({ length: 40 }, (_, i) => 10 + i)).at(-1)).toBeCloseTo(100, 5);
        expect(rsi(Array.from({ length: 40 }, (_, i) => 100 - i)).at(-1)).toBeCloseTo(0, 5);
        const flat = rsi(Array.from({ length: 200 }, (_, i) => 100 + (i % 2 ? 1 : -1))).at(-1)!;
        expect(flat).toBeGreaterThan(40);
        expect(flat).toBeLessThan(60);
    });

    test("MACD histogram is positive in an accelerating rise", () => {
        const c = Array.from({ length: 120 }, (_, i) => 100 * 1.01 ** i);
        const m = macd(c);
        expect(m.line.at(-1)!).toBeGreaterThan(0);
        expect(m.hist.at(-1)!).toBeGreaterThan(0);
    });

    test("Bollinger bands contain a calm series", () => {
        const c = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i) * 2);
        const b = bollinger(c);
        expect(b.upper.at(-1)!).toBeGreaterThan(c.at(-1)!);
        expect(b.lower.at(-1)!).toBeLessThan(c.at(-1)!);
    });

    test("ATR equals the bar range when every bar has the same range and no gaps", () => {
        const h = new Array(40).fill(11);
        const l = new Array(40).fill(9);
        const c = new Array(40).fill(10);
        expect(atr(h, l, c).at(-1)).toBeCloseTo(2, 8);
    });

    test("correlation and beta", () => {
        const a = Array.from({ length: 60 }, (_, i) => Math.sin(i / 3));
        expect(correlation(a, a)).toBeCloseTo(1, 8);
        expect(correlation(a, a.map((v) => -v))).toBeCloseTo(-1, 8);
        expect(beta(a.map((v) => v * 2), a)).toBeCloseTo(2, 8);
        expect(correlation([1, 2], [1, 2])).toBeNull();
    });

    test("supertrend follows a clean trend; pivots find the turn", () => {
        const up = series(150, 0.006, 3);
        const st = supertrend(up.map((b) => b.high), up.map((b) => b.low), up.map((b) => b.close));
        expect(st.dir.at(-1)).toBe(1);
        const v = [5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7];
        const p = pivots(v.map((x) => x + 0.5), v.map((x) => x - 0.5), 3, 3);
        expect(p.some((x) => x.kind === "low" && x.index === 4)).toBe(true);
    });
});

test.describe("signal confluence (model vote counting)", () => {
    test("a weak lean is neutral, not a supporter", () => {
        expect(lean(0.05)).toBe(0);
        expect(lean(-0.09)).toBe(0);
        expect(lean(0.1)).toBe(1);
        expect(lean(-0.4)).toBe(-1);
        expect(lean(NaN)).toBe(0);
        expect(makeVote("x", "X", 0.03, 60).side).toBe("HOLD");
    });

    test("the ADA case: 1 buy, 2 sell, 4 barely-positive holds is MIXED, not SEXTET", () => {
        const votes = [
            makeVote("technical_ensemble", "Technical", 0.04, 20),
            makeVote("random_forest", "Trees", -0.3, 48),
            makeVote("lstm", "Sequence", -0.6, 85),
            makeVote("support_resistance", "S/R", 0.6, 78),
            makeVote("volume_profile", "Volume", 0.05, 45),
            makeVote("sentiment", "News", 0.02, 30),
            makeVote("cnn_pattern", "CNN", 0.06, 31),
        ];
        const t = tallyVotes(votes, 0.03); // overall direction slightly positive, as on the page
        expect(t.agree).toBe(1);
        expect(t.oppose).toBe(2);
        expect(t.neutral).toBe(4);
        expect(t.level).toBe("MIXED");
        expect(t.bonus).toBeLessThan(0); // disagreement lowers confidence instead of adding 22
    });

    test("real agreement still earns the bonus, and each model counts once", () => {
        const six = ["a", "b", "c", "d", "e", "f"].map((id) => makeVote(id, id, 0.5, 70));
        const t = tallyVotes([...six, makeVote("g", "g", -0.5, 60)], 0.4);
        expect(t.agree).toBe(6);
        expect(t.oppose).toBe(1);
        expect(t.level).toBe("SEXTET");
        expect(t.bonus).toBe(22 - 5);
        expect(tallyVotes(six.slice(0, 2), 0.4).level).toBe("PARTIAL");
        expect(tallyVotes(six, -0.4).level).toBe("MIXED"); // six models against the direction
    });
});

test.describe("trader-desk engine", () => {
    test("a steady uptrend with a rising leader leans long with a coherent plan", () => {
        const bars = series(400, 0.004, 11);
        const leader = series(400, 0.003, 11, 50000); // same shocks, so highly correlated
        const a = analyse({ symbol: "TEST", type: "crypto", timeframe: "4h", bars, higher: [{ timeframe: "1d", bars: series(300, 0.006, 5) }], leaders: [{ symbol: "BTC", name: "Bitcoin", bars: leader }] });
        expect(a.techScore).toBeGreaterThan(18);
        expect(["BUY", "STRONG BUY", "HOLD"]).toContain(a.verdict);
        expect(a.concepts.length).toBeGreaterThanOrEqual(18);
        expect(a.leaders[0].corr!).toBeGreaterThan(0.9);
        expect(a.leaders[0].trendLabel).toBe("Uptrend");
        if (a.plan.side === "long") {
            expect(a.plan.stop!).toBeLessThan(a.price);
            expect(a.plan.target1!).toBeGreaterThan(a.price);
            expect(a.plan.target2!).toBeGreaterThan(a.plan.target1!);
            expect(a.plan.rr1!).toBeGreaterThanOrEqual(1.2);
        }
        expect(a.projection.low).toBeLessThan(a.projection.high);
        expect(a.confidence).toBeGreaterThanOrEqual(25);
        expect(a.confidence).toBeLessThanOrEqual(92);
    });

    test("a steady downtrend scores negative and never produces a long plan", () => {
        const bars = series(400, -0.004, 21);
        const a = analyse({ symbol: "TEST", type: "crypto", timeframe: "4h", bars, higher: [], leaders: [] });
        expect(a.techScore).toBeLessThan(-18);
        expect(a.plan.side).not.toBe("long");
        if (a.plan.side === "short") expect(a.plan.stop!).toBeGreaterThan(a.price);
    });

    test("a falling leader pulls a correlated alt's score down", () => {
        const bars = series(400, 0.004, 31);
        const leader = series(400, -0.004, 31, 50000); // same shocks, opposite drift
        const alone = analyse({ symbol: "ALT", type: "crypto", timeframe: "4h", bars, higher: [], leaders: [] });
        const led = analyse({ symbol: "ALT", type: "crypto", timeframe: "4h", bars, higher: [], leaders: [{ symbol: "BTC", name: "Bitcoin", bars: leader }] });
        expect(led.leaders[0].corr!).toBeGreaterThan(0.6);
        expect(led.leaderBias).toBeLessThan(0);
        expect(led.score).toBeLessThan(alone.score);
    });

    test("backtest counts are consistent and the score is deterministic", () => {
        const bars = series(400, 0.001, 41);
        const full = analyse({ symbol: "T", type: "crypto", timeframe: "4h", bars, higher: [], leaders: [] });
        expect(full.backtest.barsTested).toBeGreaterThan(100);
        expect(full.backtest.longSignals + full.backtest.shortSignals).toBeLessThanOrEqual(full.backtest.barsTested);
        const early = analyse({ symbol: "T", type: "crypto", timeframe: "4h", bars: bars.slice(0, 300), higher: [], leaders: [] });
        const again = analyse({ symbol: "T", type: "crypto", timeframe: "4h", bars: bars.slice(0, 300).map((b) => ({ ...b })), higher: [], leaders: [] });
        expect(early.techScore).toBe(again.techScore);
    });

    test("evaluateTradeRules returns 6 deterministic rule gates and flags vetoes", () => {
        const bars = series(400, 0.004, 11);
        const leader = series(400, 0.003, 11, 50000);
        const a = analyse({ symbol: "TEST", type: "crypto", timeframe: "4h", bars, higher: [{ timeframe: "1d", bars: series(300, 0.006, 5) }], leaders: [{ symbol: "BTC", name: "Bitcoin", bars: leader }] });
        const rep = evaluateTradeRules(a);
        expect(rep.gates).toHaveLength(6);
        expect(rep.passed + rep.warnings + rep.failed).toBe(6);

        const vetoed = evaluateTradeRules({
            ...a,
            verdict: "HOLD",
            adjustments: ["Higher timeframes oppose the move"],
            plan: { ...a.plan, side: "none", stop: null, rr1: null },
        });
        expect(vetoed.failed).toBeGreaterThanOrEqual(1);
        expect(vetoed.actionable).toBe(false);
    });

    test("summarizeNewsSentiment counts labels and computes mood", () => {
        const bull = summarizeNewsSentiment([
            { sentiment_label: "BULLISH", sentiment_score: 0.6 },
            { sentiment_label: "BULLISH", sentiment_score: 0.4 },
            { sentiment_label: "NEUTRAL", sentiment_score: 0.0 },
        ]);
        expect(bull.total).toBe(3);
        expect(bull.bullish).toBe(2);
        expect(bull.moodLabel).toBe("Bullish");

        const empty = summarizeNewsSentiment([]);
        expect(empty.total).toBe(0);
        expect(empty.moodLabel).toBe("Mixed");
    });

    test("every expert concept has a Hinglish meaning and buildTradePlaybook gives entry/exit guidance", () => {
        const bars = series(400, 0.004, 11);
        const leader = series(400, 0.003, 11, 50000);
        const a = analyse({ symbol: "TEST", type: "crypto", timeframe: "30m", bars, higher: [{ timeframe: "1h", bars: series(300, 0.005, 5) }], leaders: [{ symbol: "BTC", name: "Bitcoin", bars: leader }] });
        for (const c of a.concepts) {
            expect(CONCEPT_HINGLISH[c.id], `Missing Hinglish entry for ${c.id}`).toBeDefined();
        }
        const rep = evaluateTradeRules(a);
        const pb = buildTradePlaybook(a, rep, (v) => (v == null ? "—" : `$${v.toFixed(2)}`));
        expect(["HIGH", "MEDIUM", "WAIT"]).toContain(pb.grade);
        expect(pb.whenToEnter.length).toBeGreaterThan(10);
        expect(pb.whyReasons.length).toBeGreaterThanOrEqual(1);
        expect(pb.whenToExit.length).toBeGreaterThanOrEqual(2);
    });
});
