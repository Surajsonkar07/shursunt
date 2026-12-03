/**
 * Trader-desk engine: a rule-based read of a chart the way a discretionary trader works through it —
 * trend first, then momentum, volatility, volume, structure and the signal candle — followed by
 * the higher timeframes and the market leaders (BTC/ETH for crypto, NIFTY for NSE stocks).
 *
 * Everything is deterministic and explained; no value is invented. Analysis only.
 */
import {
    adx as adxFn,
    atr as atrFn,
    beta as betaFn,
    bollinger,
    clamp,
    correlation,
    ema,
    ichimoku,
    isNum,
    macd as macdFn,
    obv as obvFn,
    pivots as pivotsFn,
    rollingVwap,
    rsi as rsiFn,
    slopePct,
    sma,
    stochRsi,
    supertrend,
    type Pivot,
} from "./indicators";

export interface Bar {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

export type ConceptGroup = "Trend" | "Momentum" | "Volatility" | "Volume" | "Structure" | "Pattern";
export type Verdict = "STRONG BUY" | "BUY" | "HOLD" | "SELL" | "STRONG SELL";

export interface Concept {
    id: string;
    group: ConceptGroup;
    name: string;
    /** the measured value, human readable */
    reading: string;
    /** -1 (bearish) … +1 (bullish) */
    score: number;
    weight: number;
    note: string;
}

export interface TimeframeRead {
    timeframe: string;
    score: number; // -1..1
    label: "Uptrend" | "Downtrend" | "Range";
    rsi: number | null;
    aboveEma200: boolean | null;
    primary?: boolean;
}

export interface LeaderRead {
    symbol: string;
    name: string;
    corr: number | null;
    /** correlation of this asset's bar with the leader's PREVIOUS bar; above ~0.15 it tends to follow with a lag */
    lagCorr: number | null;
    beta: number | null;
    trendScore: number;
    trendLabel: TimeframeRead["label"];
    changePct: number;
    /** asset return minus leader return over the comparison window, in % points */
    relStrengthPct: number | null;
    samples: number;
    note: string;
}

export interface TradePlan {
    side: "long" | "short" | "none";
    entryLow: number | null;
    entryHigh: number | null;
    stop: number | null;
    target1: number | null;
    target2: number | null;
    riskPct: number | null;
    rr1: number | null;
    rr2: number | null;
    breakoutAbove: number | null;
    breakdownBelow: number | null;
    note: string;
}

export interface Backtest {
    horizonBars: number;
    barsTested: number;
    longSignals: number;
    longHitRate: number | null;
    longAvgReturnPct: number | null;
    shortSignals: number;
    shortHitRate: number | null;
    shortAvgReturnPct: number | null;
    baselineUpRate: number | null;
    note: string;
}

export interface ExpertAnalysis {
    symbol: string;
    type: "stock" | "crypto";
    timeframe: string;
    price: number;
    asOf: number;
    bars: number;
    verdict: Verdict;
    /** final blended score, -100..100 */
    score: number;
    /** primary-timeframe technical score, -100..100 */
    techScore: number;
    confidence: number;
    headline: string;
    weights: { technical: number; higherTimeframes: number; leaders: number };
    concepts: Concept[];
    groups: { group: ConceptGroup; score: number }[];
    timeframes: TimeframeRead[];
    leaders: LeaderRead[];
    leaderBias: number;
    leaderNote: string;
    plan: TradePlan;
    projection: { horizonBars: number; horizonLabel: string; expected: number; low: number; high: number; atr: number; atrPct: number };
    levels: { support: number[]; resistance: number[]; ema9: number | null; ema21: number | null; ema50: number | null; ema200: number | null; vwap: number | null; supertrend: number | null };
    backtest: Backtest;
    adjustments: string[];
    notes: string[];
    invalidation: string[];
}

// ---------------------------------------------------------------------------
// Indicator context
// ---------------------------------------------------------------------------

interface Ctx {
    n: number;
    open: number[];
    high: number[];
    low: number[];
    close: number[];
    vol: number[];
    hasVolume: boolean;
    e9: number[];
    e21: number[];
    e50: number[];
    e200: number[];
    rsi: number[];
    macd: ReturnType<typeof macdFn>;
    st: ReturnType<typeof stochRsi>;
    bb: ReturnType<typeof bollinger>;
    atr: number[];
    adx: ReturnType<typeof adxFn>;
    obv: number[];
    obvEma: number[];
    vwap: number[];
    sup: ReturnType<typeof supertrend>;
    ichi: ReturnType<typeof ichimoku>;
    piv: Pivot[];
    volSma: number[];
}

const PIVOT_RIGHT = 3;

function buildCtx(bars: Bar[]): Ctx {
    const open = bars.map((b) => b.open);
    const high = bars.map((b) => b.high);
    const low = bars.map((b) => b.low);
    const close = bars.map((b) => b.close);
    const vol = bars.map((b) => b.volume || 0);
    const o = obvFn(close, vol);
    return {
        n: bars.length,
        open,
        high,
        low,
        close,
        vol,
        hasVolume: vol.some((v) => v > 0),
        e9: ema(close, 9),
        e21: ema(close, 21),
        e50: ema(close, 50),
        e200: ema(close, 200),
        rsi: rsiFn(close, 14),
        macd: macdFn(close),
        st: stochRsi(close),
        bb: bollinger(close, 20, 2),
        atr: atrFn(high, low, close, 14),
        adx: adxFn(high, low, close, 14),
        obv: o,
        obvEma: ema(o, 20),
        vwap: rollingVwap(high, low, close, vol, 20),
        sup: supertrend(high, low, close, 10, 3),
        ichi: ichimoku(high, low, close),
        piv: pivotsFn(high, low, 3, PIVOT_RIGHT),
        volSma: sma(vol, 20),
    };
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function decimalsFor(price: number): number {
    const a = Math.abs(price);
    return a >= 1000 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 8;
}

function makeFmt(type: "stock" | "crypto", symbol: string, ref: number) {
    const cur = symbol.startsWith("^") ? "" : type === "stock" ? "₹" : "$";
    const d = decimalsFor(ref);
    return (v: number | null | undefined) =>
        isNum(v) ? `${cur}${v.toLocaleString(type === "stock" ? "en-IN" : "en-US", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d })}` : "—";
}

/** Pivots already confirmed at bar i (no look-ahead), newest last. */
function confirmedPivots(ctx: Ctx, i: number, kind: Pivot["kind"], lookback: number): Pivot[] {
    return ctx.piv.filter((p) => p.kind === kind && p.index <= i - PIVOT_RIGHT && p.index >= i - lookback);
}

function clusterLevels(prices: number[], tolerance: number): number[] {
    if (!prices.length) return [];
    const sorted = [...prices].sort((a, b) => a - b);
    const out: number[] = [];
    let group = [sorted[0]];
    for (let k = 1; k < sorted.length; k++) {
        if (sorted[k] - group[group.length - 1] <= tolerance) group.push(sorted[k]);
        else {
            out.push(group.reduce((s, v) => s + v, 0) / group.length);
            group = [sorted[k]];
        }
    }
    out.push(group.reduce((s, v) => s + v, 0) / group.length);
    return out;
}

function levelsAt(ctx: Ctx, i: number): { support: number[]; resistance: number[] } {
    const a = ctx.atr[i];
    const price = ctx.close[i];
    if (!isNum(a)) return { support: [], resistance: [] };
    const all = ctx.piv.filter((p) => p.index <= i - PIVOT_RIGHT && p.index >= i - 200).map((p) => p.price);
    const levels = clusterLevels(all, a * 0.6);
    return {
        support: levels.filter((l) => l < price - a * 0.15).sort((x, y) => y - x),
        resistance: levels.filter((l) => l > price + a * 0.15).sort((x, y) => x - y),
    };
}

// ---------------------------------------------------------------------------
// The 20 concept checks
// ---------------------------------------------------------------------------

type Check = { score: number; reading: string; note: string; skip?: boolean };

function barsSinceFlip(series: number[], i: number, max = 60): number {
    const s = sign(series[i]);
    for (let k = 1; k <= max && i - k >= 0; k++) {
        if (!isNum(series[i - k])) return max;
        if (sign(series[i - k]) !== s) return k;
    }
    return max;
}

function conceptsAt(ctx: Ctx, i: number, fmt: (v: number) => string): Concept[] {
    const { close, high, low, open, vol } = ctx;
    const price = close[i];
    const a = isNum(ctx.atr[i]) && ctx.atr[i] > 0 ? ctx.atr[i] : Math.max(price * 0.01, 1e-12);
    const out: Concept[] = [];
    const add = (id: string, group: ConceptGroup, name: string, weight: number, c: Check) => {
        if (c.skip) return;
        out.push({ id, group, name, weight, score: clamp(c.score, -1, 1), reading: c.reading, note: c.note });
    };

    const e9 = ctx.e9[i];
    const e21 = ctx.e21[i];
    const e50 = ctx.e50[i];
    const e200 = ctx.e200[i];

    // 1. EMA stack
    add("ema-stack", "Trend", "EMA stack 9 / 21 / 50 / 200", 8, (() => {
        const pairs: [number, number, string][] = [
            [price, e9, "price>9"],
            [e9, e21, "9>21"],
            [e21, e50, "21>50"],
            [e50, e200, "50>200"],
        ];
        const valid = pairs.filter(([x, y]) => isNum(x) && isNum(y));
        if (!valid.length) return { score: 0, reading: "—", note: "Not enough history.", skip: true };
        const up = valid.filter(([x, y]) => x > y).length;
        const score = (up - (valid.length - up)) / valid.length;
        const reading = up === valid.length ? "Fully stacked bullish" : up === 0 ? "Fully stacked bearish" : `${up} of ${valid.length} bullish`;
        const note =
            up === valid.length
                ? "Price above the 9, the 9 above the 21, 50 and 200 — every average agrees the path of least resistance is up."
                : up === 0
                  ? "Price under every average and the averages fanned out downward — sellers own this chart."
                  : "Averages are tangled: the trend is in transition, so expect chop until they re-order.";
        return { score, reading, note };
    })());

    // 2. EMA 9/21 cross
    add("ema-cross", "Trend", "EMA 9 × 21 cross", 6, (() => {
        if (!isNum(e9) || !isNum(e21)) return { score: 0, reading: "—", note: "", skip: true };
        const diff = ctx.e9.map((v, k) => (isNum(v) && isNum(ctx.e21[k]) ? v - ctx.e21[k] : NaN));
        const since = barsSinceFlip(diff, i, 60);
        const dir = sign(e9 - e21);
        const strength = since <= 5 ? 1 : since <= 15 ? 0.7 : 0.45;
        const side = dir > 0 ? "above" : "below";
        const reading = since >= 60 ? `9 ${side} 21 for 60+ bars` : `${dir > 0 ? "Bullish" : "Bearish"} cross ${since} bar${since === 1 ? "" : "s"} ago`;
        const note =
            since <= 5
                ? `Fresh ${dir > 0 ? "bullish" : "bearish"} cross — the short-term trend has just turned; the first pullback to the 9 is the cleaner entry than chasing.`
                : since <= 15
                  ? `The 9 has been ${side} the 21 for ${since} bars — the move is established but not old.`
                  : `The 9 has been ${side} the 21 for a long time — trend intact, but late entries carry more risk.`;
        return { score: dir * strength, reading, note };
    })());

    // 3. Price vs EMA 200
    add("ema-200", "Trend", "Price vs EMA 200", 6, (() => {
        const ref = isNum(e200) ? e200 : e50;
        if (!isNum(ref)) return { score: 0, reading: "—", note: "", skip: true };
        const label = isNum(e200) ? "EMA 200" : "EMA 50 (200 not available yet)";
        const distPct = ((price - ref) / ref) * 100;
        const reading = `${distPct >= 0 ? "+" : ""}${distPct.toFixed(1)}% vs ${isNum(e200) ? "200" : "50"}`;
        const note =
            price > ref
                ? `Above the ${label} at ${fmt(ref)} — the long-term bias is up; I only want longs or nothing.`
                : `Below the ${label} at ${fmt(ref)} — the long-term bias is down; rallies are suspect until it is reclaimed.`;
        return { score: clamp((price - ref) / a / 3, -1, 1), reading, note };
    })());

    // 4. EMA 50 slope
    add("ema50-slope", "Trend", "EMA 50 slope", 3, (() => {
        if (!isNum(e50) || !isNum(ctx.e50[i - 10])) return { score: 0, reading: "—", note: "", skip: true };
        const movePct = slopePct(ctx.e50, i, 10) * 10 * 100;
        const atrPct = (a / price) * 100;
        const score = clamp(movePct / (atrPct * 1.5), -1, 1);
        return {
            score,
            reading: `${movePct >= 0 ? "+" : ""}${movePct.toFixed(2)}% over 10 bars`,
            note: Math.abs(score) < 0.25 ? "The 50 is flat — a sideways market; breakouts fail more often here." : score > 0 ? "The 50 is rising — the intermediate trend is up." : "The 50 is falling — the intermediate trend is down.",
        };
    })());

    // 5. Supertrend
    add("supertrend", "Trend", "Supertrend (10, 3)", 5, (() => {
        const d = ctx.sup.dir[i];
        if (!d) return { score: 0, reading: "—", note: "", skip: true };
        const since = barsSinceFlip(ctx.sup.dir, i, 40);
        return {
            score: d * (since <= 5 ? 1 : 0.8),
            reading: `${d > 0 ? "Long" : "Short"} since ${since >= 40 ? "40+" : since} bars · line ${fmt(ctx.sup.line[i])}`,
            note: d > 0 ? `Trailing support sits at ${fmt(ctx.sup.line[i])}; while price holds it, the trend-follower stays long.` : `Trailing resistance sits at ${fmt(ctx.sup.line[i])}; until price closes above it the trend-follower stays out or short.`,
        };
    })());

    // 6. Ichimoku cloud
    add("ichimoku", "Trend", "Ichimoku cloud", 4, (() => {
        const sa = ctx.ichi.spanA[i];
        const sb = ctx.ichi.spanB[i];
        const tk = ctx.ichi.tenkan[i];
        const kj = ctx.ichi.kijun[i];
        if (!isNum(sa) || !isNum(sb) || !isNum(tk) || !isNum(kj)) return { score: 0, reading: "—", note: "", skip: true };
        const top = Math.max(sa, sb);
        const bot = Math.min(sa, sb);
        const pos = price > top ? 1 : price < bot ? -1 : 0;
        return {
            score: pos * 0.7 + sign(tk - kj) * 0.3,
            reading: pos > 0 ? "Above the cloud" : pos < 0 ? "Below the cloud" : "Inside the cloud",
            note: pos > 0 ? "Clear of the cloud with it underneath as support." : pos < 0 ? "Under the cloud — it now acts as overhead supply." : "Inside the cloud: no-man's land, the weakest place to initiate.",
        };
    })());

    // 7. ADX / DI
    const adxV = ctx.adx.adx[i];
    const pDI = ctx.adx.plusDI[i];
    const mDI = ctx.adx.minusDI[i];
    add("adx", "Trend", "ADX / DI trend strength", 5, (() => {
        if (!isNum(adxV) || !isNum(pDI) || !isNum(mDI)) return { score: 0, reading: "—", note: "", skip: true };
        const strength = clamp((adxV - 15) / 20, 0, 1);
        return {
            score: sign(pDI - mDI) * strength,
            reading: `ADX ${adxV.toFixed(0)} · +DI ${pDI.toFixed(0)} / −DI ${mDI.toFixed(0)}`,
            note: adxV < 18 ? "ADX under 18 — there is no trend to follow; this is a range, so fade edges or wait." : adxV < 25 ? "A trend is trying to form but is not strong yet." : `ADX ${adxV.toFixed(0)} — a real trend with ${pDI > mDI ? "buyers" : "sellers"} in control; trade with it, not against it.`,
        };
    })());

    // 8. RSI
    const r = ctx.rsi[i];
    add("rsi", "Momentum", "RSI 14", 6, (() => {
        if (!isNum(r)) return { score: 0, reading: "—", note: "", skip: true };
        let score: number;
        let note: string;
        if (r >= 78) {
            score = 0.2;
            note = "Overbought. Strength, but I do not chase here — wait for a pullback or a tight flag.";
        } else if (r >= 55) {
            score = clamp((r - 50) / 20, 0, 1);
            note = "In the bullish zone (55–75): momentum supports longs and dips are being bought.";
        } else if (r > 45) {
            score = (r - 50) / 20;
            note = "Mid-range — momentum is undecided.";
        } else if (r > 25) {
            score = clamp((r - 50) / 20, -1, 0);
            note = "In the bearish zone (25–45): rallies are being sold.";
        } else {
            score = -0.2;
            note = "Deeply oversold. Weak, but shorting into the hole is poor risk — a snap-back bounce is likely first.";
        }
        return { score, reading: r.toFixed(1), note };
    })());

    // 9. MACD
    add("macd", "Momentum", "MACD (12, 26, 9)", 7, (() => {
        const h = ctx.macd.hist[i];
        const l = ctx.macd.line[i];
        const h3 = ctx.macd.hist[i - 3];
        if (!isNum(h) || !isNum(l)) return { score: 0, reading: "—", note: "", skip: true };
        const rising = isNum(h3) ? sign(h - h3) : 0;
        const since = barsSinceFlip(ctx.macd.hist, i, 30);
        return {
            score: 0.5 * sign(h) + 0.25 * sign(l) + 0.25 * rising,
            reading: `${h > 0 ? "Above" : "Below"} signal${since <= 5 ? ` (crossed ${since} bars ago)` : ""} · histogram ${rising > 0 ? "rising" : rising < 0 ? "falling" : "flat"}`,
            note:
                h > 0 && rising > 0
                    ? "MACD above its signal with an expanding histogram — momentum is accelerating up."
                    : h > 0
                      ? "MACD above signal but the histogram is shrinking — upside momentum is fading; tighten up."
                      : rising > 0
                        ? "MACD below signal but the histogram is recovering — selling pressure is easing."
                        : "MACD below its signal with a falling histogram — downside momentum is in control.",
        };
    })());

    // 10. Stochastic RSI
    add("stoch-rsi", "Momentum", "Stochastic RSI", 4, (() => {
        const k = ctx.st.k[i];
        const d = ctx.st.d[i];
        if (!isNum(k) || !isNum(d)) return { score: 0, reading: "—", note: "", skip: true };
        let score = sign(k - d) * 0.3;
        let note = "No extreme — timing signal only.";
        if (k < 20 && k > d) {
            score = 0.8;
            note = "Turning up out of oversold — a good timing trigger for longs if the trend agrees.";
        } else if (k > 80 && k < d) {
            score = -0.8;
            note = "Rolling over from overbought — a timing trigger for exits or shorts.";
        } else if (k > 80) note = "Pinned high — strong, but late for a new entry.";
        else if (k < 20) note = "Pinned low — weak, but late for a new short.";
        return { score, reading: `K ${k.toFixed(0)} / D ${d.toFixed(0)}`, note };
    })());

    // 11. RSI divergence
    add("divergence", "Momentum", "RSI divergence", 5, (() => {
        const lows = confirmedPivots(ctx, i, "low", 60).slice(-2);
        const highs = confirmedPivots(ctx, i, "high", 60).slice(-2);
        if (lows.length === 2 && i - lows[1].index <= 15 && isNum(ctx.rsi[lows[0].index]) && isNum(ctx.rsi[lows[1].index])) {
            if (lows[1].price < lows[0].price && ctx.rsi[lows[1].index] > ctx.rsi[lows[0].index] + 2) {
                return { score: 1, reading: "Bullish divergence", note: "Price made a lower low but RSI made a higher low — sellers are running out of force. Often marks the end of a leg down." };
            }
        }
        if (highs.length === 2 && i - highs[1].index <= 15 && isNum(ctx.rsi[highs[0].index]) && isNum(ctx.rsi[highs[1].index])) {
            if (highs[1].price > highs[0].price && ctx.rsi[highs[1].index] < ctx.rsi[highs[0].index] - 2) {
                return { score: -1, reading: "Bearish divergence", note: "Price made a higher high but RSI made a lower high — buyers are tiring. I stop adding and trail stops." };
            }
        }
        return { score: 0, reading: "None", note: "Momentum is confirming price; no divergence." };
    })());

    // 12. Bollinger bands
    add("bollinger", "Volatility", "Bollinger Bands (20, 2)", 5, (() => {
        const pb = ctx.bb.pctB[i];
        const w = ctx.bb.width[i];
        if (!isNum(pb) || !isNum(w)) return { score: 0, reading: "—", note: "", skip: true };
        const hist = ctx.bb.width.slice(Math.max(0, i - 119), i + 1).filter(isNum);
        const rank = hist.filter((x) => x <= w).length / hist.length;
        const trending = isNum(adxV) && adxV > 25;
        if (rank <= 0.15) return { score: 0, reading: `Squeeze · %B ${pb.toFixed(2)}`, note: "Bands are the tightest in months — volatility is coiled. Do not guess the direction; trade the break that comes with volume." };
        if (pb > 1) return { score: trending && pDI > mDI ? 0.6 : -0.4, reading: `Above upper band · %B ${pb.toFixed(2)}`, note: trending ? "Walking the upper band in a strong trend — leave it alone until it closes back inside." : "Stretched above the upper band without a strong trend — odds favour a pullback to the mid-band." };
        if (pb < 0) return { score: trending && mDI > pDI ? -0.6 : 0.4, reading: `Below lower band · %B ${pb.toFixed(2)}`, note: trending ? "Walking the lower band in a strong downtrend — do not catch the knife." : "Stretched below the lower band without a strong trend — odds favour a bounce to the mid-band." };
        return { score: clamp((pb - 0.5) * 1.2, -0.6, 0.6), reading: `%B ${pb.toFixed(2)}`, note: pb > 0.5 ? "Holding the upper half of the bands — buyers have the edge." : "Holding the lower half of the bands — sellers have the edge." };
    })());

    // 13. Volume confirmation
    add("volume", "Volume", "Volume confirmation", 5, (() => {
        const avg = ctx.volSma[i - 1];
        if (!ctx.hasVolume || !isNum(avg) || avg <= 0) return { score: 0, reading: "No volume data", note: "", skip: true };
        let net = 0;
        for (let k = 0; k < 3 && i - k >= 0; k++) net += sign(close[i - k] - open[i - k]) * vol[i - k];
        const ratio = vol[i] / avg;
        const score = clamp(net / (3 * avg), -1, 1);
        return {
            score,
            reading: `${ratio.toFixed(1)}× average`,
            note: ratio < 0.7 ? "Volume is thin — moves on low volume are easy to reverse; I size down." : score > 0.3 ? "Up bars are coming on above-average volume — real buying, not drift." : score < -0.3 ? "Down bars are coming on above-average volume — real distribution." : "Volume is ordinary; it neither confirms nor denies.",
        };
    })());

    // 14. OBV
    add("obv", "Volume", "On-balance volume", 4, (() => {
        if (!ctx.hasVolume || !isNum(ctx.obvEma[i]) || i < 10) return { score: 0, reading: "—", note: "", skip: true };
        const above = sign(ctx.obv[i] - ctx.obvEma[i]);
        const slope = sign(ctx.obv[i] - ctx.obv[i - 10]);
        const priceSlope = sign(close[i] - close[i - 10]);
        const diverges = slope !== 0 && priceSlope !== 0 && slope !== priceSlope;
        return {
            score: above * 0.6 + slope * 0.4,
            reading: `${above > 0 ? "Above" : "Below"} its 20-EMA${diverges ? " · diverging from price" : ""}`,
            note: diverges ? (slope > 0 ? "OBV is rising while price slips — accumulation under the surface." : "OBV is falling while price holds up — distribution; rallies are being sold into.") : above > 0 ? "Volume flow confirms the advance." : "Volume flow confirms the decline.",
        };
    })());

    // 15. VWAP
    add("vwap", "Volume", "20-bar VWAP", 3, (() => {
        const v = ctx.vwap[i];
        if (!ctx.hasVolume || !isNum(v)) return { score: 0, reading: "—", note: "", skip: true };
        return {
            score: clamp((price - v) / a / 1.5, -1, 1),
            reading: `${price >= v ? "Above" : "Below"} · ${fmt(v)}`,
            note: price >= v ? "Trading above the average price paid recently — the average recent buyer is in profit and will defend dips." : "Trading below the average price paid recently — trapped longs will sell into bounces.",
        };
    })());

    // 16. Market structure
    add("structure", "Structure", "Market structure (swings)", 7, (() => {
        const hs = confirmedPivots(ctx, i, "high", 120).slice(-2);
        const ls = confirmedPivots(ctx, i, "low", 120).slice(-2);
        if (hs.length < 2 || ls.length < 2) return { score: 0, reading: "—", note: "", skip: true };
        const hh = sign(hs[1].price - hs[0].price);
        const hl = sign(ls[1].price - ls[0].price);
        const reading = `${hh > 0 ? "Higher" : hh < 0 ? "Lower" : "Equal"} highs, ${hl > 0 ? "higher" : hl < 0 ? "lower" : "equal"} lows`;
        const note =
            hh > 0 && hl > 0
                ? `An uptrend by definition. The last higher low at ${fmt(ls[1].price)} is the line in the sand.`
                : hh < 0 && hl < 0
                  ? `A downtrend by definition. The last lower high at ${fmt(hs[1].price)} must break to change that.`
                  : hh > 0
                    ? "Higher highs but lower lows — an expanding, unstable range."
                    : "Lower highs with higher lows — a contracting triangle; a break is coming.";
        return { score: (hh + hl) / 2, reading, note };
    })());

    // 17. Breakout (Donchian 20)
    add("breakout", "Structure", "20-bar breakout", 5, (() => {
        if (i < 21) return { score: 0, reading: "—", note: "", skip: true };
        let hi = -Infinity;
        let lo = Infinity;
        for (let k = i - 20; k < i; k++) {
            hi = Math.max(hi, high[k]);
            lo = Math.min(lo, low[k]);
        }
        const avg = ctx.volSma[i - 1];
        const strongVol = !ctx.hasVolume || (isNum(avg) && vol[i] > avg * 1.2);
        if (price > hi) return { score: strongVol ? 1 : 0.6, reading: `Closed above ${fmt(hi)}`, note: strongVol ? "A 20-bar breakout on expanding volume — the best kind. Old resistance should now act as support." : "A 20-bar breakout, but volume did not expand — treat it as unconfirmed until it holds a retest." };
        if (price < lo) return { score: strongVol ? -1 : -0.6, reading: `Closed below ${fmt(lo)}`, note: strongVol ? "A 20-bar breakdown on expanding volume — sellers forced the issue. Old support is now resistance." : "A 20-bar breakdown on light volume — could be a stop-run; watch for a quick reclaim." };
        const pos = (price - lo) / (hi - lo || 1);
        return { score: 0, reading: `Inside ${fmt(lo)} – ${fmt(hi)}`, note: pos > 0.8 ? "Pressing the top of the 20-bar range — a breakout attempt is close." : pos < 0.2 ? "Sitting on the bottom of the 20-bar range — it holds here or breaks down." : "Mid-range — nothing to do until an edge is tested." };
    })());

    // 18. Support / resistance proximity
    const lv = levelsAt(ctx, i);
    add("levels", "Structure", "Support / resistance", 4, (() => {
        const s = lv.support[0];
        const rr = lv.resistance[0];
        if (!isNum(s) && !isNum(rr)) return { score: 0, reading: "—", note: "", skip: true };
        if (!isNum(rr)) return { score: 0.3, reading: `Support ${fmt(s)} · no resistance overhead`, note: "No swing resistance above — blue sky, the path up is clear of supply." };
        if (!isNum(s)) return { score: -0.3, reading: `Resistance ${fmt(rr)} · no support below`, note: "No swing support underneath — if it slips there is nothing nearby to catch it." };
        const dS = (price - s) / a;
        const dR = (rr - price) / a;
        return {
            score: clamp((dR - dS) / (dR + dS), -1, 1),
            reading: `S ${fmt(s)} (${dS.toFixed(1)} ATR) · R ${fmt(rr)} (${dR.toFixed(1)} ATR)`,
            note: dS < dR ? "Closer to support than resistance — the reward to the upside is larger than the risk to the level." : "Closer to resistance than support — buying here means buying into supply with the stop far away.",
        };
    })());

    // 19. Fibonacci retracement
    add("fibonacci", "Structure", "Fibonacci retracement", 2, (() => {
        const start = Math.max(0, i - 119);
        let hiIdx = start;
        let loIdx = start;
        for (let k = start; k <= i; k++) {
            if (high[k] > high[hiIdx]) hiIdx = k;
            if (low[k] < low[loIdx]) loIdx = k;
        }
        const hi = high[hiIdx];
        const lo = low[loIdx];
        if (hi - lo < a * 2) return { score: 0, reading: "—", note: "", skip: true };
        if (loIdx < hiIdx) {
            const ret = (hi - price) / (hi - lo);
            const score = ret < 0.236 ? 0.3 : ret <= 0.65 ? 0.7 : ret <= 0.786 ? 0 : -0.5;
            return {
                score,
                reading: `${(ret * 100).toFixed(0)}% pullback of the up-leg`,
                note: ret < 0.236 ? "Barely pulled back — strong, but the entry is extended." : ret <= 0.65 ? `In the 38–62% buy zone of the last up-leg (${fmt(hi - (hi - lo) * 0.618)} – ${fmt(hi - (hi - lo) * 0.382)}) — where trend traders reload.` : ret <= 0.786 ? "Deep pullback — the up-leg is in question." : "More than 78% retraced — the up-leg has failed.",
            };
        }
        const bounce = (price - lo) / (hi - lo);
        const score = bounce < 0.236 ? -0.3 : bounce <= 0.65 ? -0.7 : bounce <= 0.786 ? 0 : 0.5;
        return {
            score,
            reading: `${(bounce * 100).toFixed(0)}% bounce of the down-leg`,
            note: bounce < 0.236 ? "Barely bounced — weak, but shorts here are extended." : bounce <= 0.65 ? `In the 38–62% sell zone of the last down-leg (${fmt(lo + (hi - lo) * 0.382)} – ${fmt(lo + (hi - lo) * 0.618)}) — where rallies usually fail.` : bounce <= 0.786 ? "A deep bounce — the down-leg is in question." : "More than 78% recovered — the down-leg has been reversed.",
        };
    })());

    // 20. Candlestick signal
    add("candles", "Pattern", "Signal candle", 6, (() => {
        if (i < 5) return { score: 0, reading: "—", note: "", skip: true };
        const body = (k: number) => Math.abs(close[k] - open[k]);
        const range = (k: number) => Math.max(high[k] - low[k], 1e-12);
        const upper = (k: number) => high[k] - Math.max(close[k], open[k]);
        const lower = (k: number) => Math.min(close[k], open[k]) - low[k];
        const bull = (k: number) => close[k] > open[k];
        const declining = close[i - 1] < close[i - 5];
        const advancing = close[i - 1] > close[i - 5];
        // Morning / evening star
        if (!bull(i - 2) && body(i - 2) > range(i - 2) * 0.5 && body(i - 1) < range(i - 1) * 0.3 && bull(i) && close[i] > (open[i - 2] + close[i - 2]) / 2 && declining)
            return { score: 1, reading: "Morning star", note: "Three-bar reversal after a decline: sellers exhausted, indecision, then buyers took back half the drop." };
        if (bull(i - 2) && body(i - 2) > range(i - 2) * 0.5 && body(i - 1) < range(i - 1) * 0.3 && !bull(i) && close[i] < (open[i - 2] + close[i - 2]) / 2 && advancing)
            return { score: -1, reading: "Evening star", note: "Three-bar reversal after an advance: buyers exhausted, indecision, then sellers took back half the rise." };
        if (bull(i) && !bull(i - 1) && close[i] >= open[i - 1] && open[i] <= close[i - 1] && body(i) > body(i - 1))
            return { score: declining ? 0.9 : 0.5, reading: "Bullish engulfing", note: "Buyers erased the whole prior bar — a shift of control, strongest after a decline or at support." };
        if (!bull(i) && bull(i - 1) && close[i] <= open[i - 1] && open[i] >= close[i - 1] && body(i) > body(i - 1))
            return { score: advancing ? -0.9 : -0.5, reading: "Bearish engulfing", note: "Sellers erased the whole prior bar — a shift of control, strongest after a rally or at resistance." };
        if (lower(i) > body(i) * 2 && upper(i) < body(i) * 0.6 && declining)
            return { score: 0.7, reading: "Hammer", note: "Long lower wick after a decline — a probe lower was rejected. Needs follow-through on the next bar." };
        if (upper(i) > body(i) * 2 && lower(i) < body(i) * 0.6 && advancing)
            return { score: -0.7, reading: "Shooting star", note: "Long upper wick after a rally — a probe higher was rejected. Needs follow-through on the next bar." };
        if (body(i) < range(i) * 0.1) return { score: 0, reading: "Doji", note: "Open and close are almost equal — indecision. The next bar decides." };
        if (body(i) > range(i) * 0.85 && range(i) > a * 0.9) return { score: bull(i) ? 0.5 : -0.5, reading: bull(i) ? "Bullish marubozu" : "Bearish marubozu", note: "A full-bodied bar closing at its extreme — one side was in control from open to close." };
        return { score: 0, reading: "No signal candle", note: "The last bars are ordinary; nothing to act on from the candles alone." };
    })());

    return out;
}

function totalScore(concepts: Concept[]): number {
    const w = concepts.reduce((s, c) => s + c.weight, 0);
    if (!w) return 0;
    return (concepts.reduce((s, c) => s + c.weight * c.score, 0) / w) * 100;
}

// ---------------------------------------------------------------------------
// Trend read for higher timeframes and leaders
// ---------------------------------------------------------------------------

export function trendRead(bars: Bar[], timeframe: string): TimeframeRead {
    if (bars.length < 30) return { timeframe, score: 0, label: "Range", rsi: null, aboveEma200: null };
    const close = bars.map((b) => b.close);
    const high = bars.map((b) => b.high);
    const low = bars.map((b) => b.low);
    const i = close.length - 1;
    const e9 = ema(close, 9)[i];
    const e21 = ema(close, 21)[i];
    const e50 = ema(close, 50)[i];
    const e200 = ema(close, 200)[i];
    const pairs = [
        [close[i], e9],
        [e9, e21],
        [e21, e50],
        [e50, e200],
    ].filter(([x, y]) => isNum(x) && isNum(y));
    const stack = pairs.length ? pairs.reduce((s, [x, y]) => s + sign(x - y), 0) / pairs.length : 0;
    const st = supertrend(high, low, close).dir[i] || 0;
    const h = macdFn(close).hist[i];
    const score = clamp(0.5 * stack + 0.3 * st + 0.2 * (isNum(h) ? sign(h) : 0), -1, 1);
    const r = rsiFn(close)[i];
    return {
        timeframe,
        score,
        label: score > 0.3 ? "Uptrend" : score < -0.3 ? "Downtrend" : "Range",
        rsi: isNum(r) ? r : null,
        aboveEma200: isNum(e200) ? close[i] > e200 : null,
    };
}

/** Log returns of two series on their common timestamps (last `max` pairs). */
function alignedReturns(a: Bar[], b: Bar[], max = 150): { ra: number[]; rb: number[]; closesA: number[]; closesB: number[] } {
    const mb = new Map(b.map((x) => [x.time, x.close]));
    const ca: number[] = [];
    const cb: number[] = [];
    for (const x of a) {
        const y = mb.get(x.time);
        if (y != null && x.close > 0 && y > 0) {
            ca.push(x.close);
            cb.push(y);
        }
    }
    const closesA = ca.slice(-(max + 1));
    const closesB = cb.slice(-(max + 1));
    const ra: number[] = [];
    const rb: number[] = [];
    for (let i = 1; i < closesA.length; i++) {
        ra.push(Math.log(closesA[i] / closesA[i - 1]));
        rb.push(Math.log(closesB[i] / closesB[i - 1]));
    }
    return { ra, rb, closesA, closesB };
}

function leaderRead(asset: Bar[], leader: { symbol: string; name: string; bars: Bar[] }, timeframe: string, selfIsLeader: boolean): LeaderRead {
    const { ra, rb, closesA, closesB } = alignedReturns(asset, leader.bars);
    const corr = correlation(ra, rb);
    const lagCorr = ra.length > 30 ? correlation(ra.slice(1), rb.slice(0, -1)) : null;
    const b = betaFn(ra, rb);
    const t = trendRead(leader.bars, timeframe);
    const win = Math.min(30, closesA.length - 1);
    const assetRet = win > 0 ? (closesA[closesA.length - 1] / closesA[closesA.length - 1 - win] - 1) * 100 : 0;
    const leadRet = win > 0 ? (closesB[closesB.length - 1] / closesB[closesB.length - 1 - win] - 1) * 100 : 0;
    const lb = leader.bars;
    const changeWin = Math.min(24, lb.length - 1);
    const changePct = changeWin > 0 ? (lb[lb.length - 1].close / lb[lb.length - 1 - changeWin].close - 1) * 100 : 0;
    let note: string;
    if (selfIsLeader) note = `Shown as confirmation only: ${leader.name} is in a${t.label === "Uptrend" ? "n uptrend" : t.label === "Downtrend" ? " downtrend" : " range"}${corr != null ? ` and the two move ${corr.toFixed(2)} together` : ""}.`;
    else if (corr == null) note = `Not enough overlapping history with ${leader.name} to measure the link.`;
    else if (corr >= 0.7) note = `Moves closely with ${leader.name} (${corr.toFixed(2)}). ${t.label === "Uptrend" ? `${leader.name} trending up is a tailwind.` : t.label === "Downtrend" ? `${leader.name} trending down is a headwind — longs here are swimming upstream.` : `${leader.name} is ranging, so no push either way.`}`;
    else if (corr >= 0.4) note = `Moderately tied to ${leader.name} (${corr.toFixed(2)}): it follows the big moves but has a life of its own.`;
    else if (corr > -0.2) note = `Largely independent of ${leader.name} right now (${corr.toFixed(2)}) — judge it on its own chart.`;
    else note = `Moving against ${leader.name} (${corr.toFixed(2)}) — weakness there has recently meant strength here.`;
    return {
        symbol: leader.symbol,
        name: leader.name,
        corr,
        lagCorr,
        beta: b,
        trendScore: t.score,
        trendLabel: t.label,
        changePct,
        relStrengthPct: win > 0 ? assetRet - leadRet : null,
        samples: ra.length,
        note,
    };
}

// ---------------------------------------------------------------------------
// Backtest of the primary-timeframe score (walk-forward, no look-ahead)
// ---------------------------------------------------------------------------

const BUY_AT = 18;
const STRONG_AT = 45;

function backtest(ctx: Ctx, horizon: number, fmt: (v: number) => string): Backtest {
    const start = Math.min(Math.max(60, ctx.n - 260), ctx.n - horizon - 30);
    const end = ctx.n - 1 - horizon;
    let longs = 0;
    let longHits = 0;
    let longRet = 0;
    let shorts = 0;
    let shortHits = 0;
    let shortRet = 0;
    let ups = 0;
    let tested = 0;
    for (let i = Math.max(start, 55); i <= end; i++) {
        const s = totalScore(conceptsAt(ctx, i, fmt));
        const fwd = (ctx.close[i + horizon] / ctx.close[i] - 1) * 100;
        tested++;
        if (fwd > 0) ups++;
        if (s >= BUY_AT) {
            longs++;
            longRet += fwd;
            if (fwd > 0) longHits++;
        } else if (s <= -BUY_AT) {
            shorts++;
            shortRet += fwd;
            if (fwd < 0) shortHits++;
        }
    }
    const pct = (x: number, y: number) => (y > 0 ? (x / y) * 100 : null);
    return {
        horizonBars: horizon,
        barsTested: Math.max(0, tested),
        longSignals: longs,
        longHitRate: pct(longHits, longs),
        longAvgReturnPct: longs ? longRet / longs : null,
        shortSignals: shorts,
        shortHitRate: pct(shortHits, shorts),
        shortAvgReturnPct: shorts ? shortRet / shorts : null,
        baselineUpRate: pct(ups, tested),
        note:
            tested < 40
                ? "Too little history for a meaningful check."
                : "How the chart-only score would have done on this instrument's own recent bars. Signals on neighbouring bars overlap, costs are ignored, and the past does not guarantee the future.",
    };
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export interface ExpertInput {
    symbol: string;
    type: "stock" | "crypto";
    timeframe: string;
    bars: Bar[];
    higher: { timeframe: string; bars: Bar[] }[];
    leaders: { symbol: string; name: string; bars: Bar[] }[];
    /** true for BTC or an index: the instrument leads its market, so the "leaders" are confirmation only */
    selfIsLeader?: boolean;
}

const HORIZON: Record<string, { bars: number; label: string; test: number }> = {
    "5m": { bars: 24, label: "next 2 hours", test: 12 },
    "15m": { bars: 16, label: "next 4 hours", test: 8 },
    "30m": { bars: 16, label: "next 8 hours", test: 8 },
    "1h": { bars: 24, label: "next 24 hours", test: 6 },
    "4h": { bars: 6, label: "next 24 hours", test: 6 },
    "1d": { bars: 5, label: "next 5 sessions", test: 5 },
    "1w": { bars: 4, label: "next 4 weeks", test: 4 },
};

export function analyse(input: ExpertInput): ExpertAnalysis {
    const { symbol, type, timeframe, bars } = input;
    const ctx = buildCtx(bars);
    const i = ctx.n - 1;
    const price = ctx.close[i];
    const fmt = makeFmt(type, symbol, price);
    const a = isNum(ctx.atr[i]) && ctx.atr[i] > 0 ? ctx.atr[i] : price * 0.01;
    const hz = HORIZON[timeframe] ?? HORIZON["4h"];

    const concepts = conceptsAt(ctx, i, fmt);
    const techScore = totalScore(concepts);
    const groupNames: ConceptGroup[] = ["Trend", "Momentum", "Volatility", "Volume", "Structure", "Pattern"];
    const groups = groupNames
        .map((g) => ({ group: g, score: totalScore(concepts.filter((c) => c.group === g)) }))
        .filter((g) => concepts.some((c) => c.group === g.group));

    // Higher timeframes
    const primaryRead = { ...trendRead(bars, timeframe), primary: true };
    const higher = input.higher.filter((h) => h.bars.length >= 30).map((h) => trendRead(h.bars, h.timeframe));
    const htfBias = higher.length ? higher.reduce((s, h) => s + h.score, 0) / higher.length : 0;

    // Leaders
    const selfIsLeader = Boolean(input.selfIsLeader);
    const leaders = input.leaders.filter((l) => l.bars.length >= 30).map((l) => leaderRead(bars, l, timeframe, selfIsLeader));
    const usable = leaders.filter((l) => l.corr != null);
    const influence = usable.length ? usable.reduce((s, l) => s + Math.abs(l.corr as number), 0) / usable.length : 0;
    const leaderBias = usable.length ? clamp(usable.reduce((s, l) => s + (l.corr as number) * l.trendScore, 0) / usable.length, -1, 1) : 0;

    // Blend
    let wT = 0.6;
    let wH = higher.length ? 0.25 : 0;
    let wL = usable.length ? 0.15 * clamp(influence / 0.6, 0, 1) * (selfIsLeader ? 0.4 : 1) : 0;
    const wSum = wT + wH + wL;
    wT /= wSum;
    wH /= wSum;
    wL /= wSum;
    let score = techScore * wT + htfBias * 100 * wH + leaderBias * 100 * wL;

    // Levels
    const lv = levelsAt(ctx, i);
    const adxV = ctx.adx.adx[i];

    // Verdict + the vetoes an experienced trader applies
    const adjustments: string[] = [];
    const ladder: Verdict[] = ["STRONG SELL", "SELL", "HOLD", "BUY", "STRONG BUY"];
    const fromScore = (s: number): Verdict => (s >= STRONG_AT ? "STRONG BUY" : s >= BUY_AT ? "BUY" : s <= -STRONG_AT ? "STRONG SELL" : s <= -BUY_AT ? "SELL" : "HOLD");
    let verdict = fromScore(score);
    const towardHold = (reason: string) => {
        const idx = ladder.indexOf(verdict);
        if (idx === 2) return;
        verdict = ladder[idx > 2 ? idx - 1 : idx + 1];
        adjustments.push(reason);
    };
    const isLong = () => verdict === "BUY" || verdict === "STRONG BUY";
    const isShort = () => verdict === "SELL" || verdict === "STRONG SELL";

    const squeeze = concepts.find((c) => c.id === "bollinger")?.reading.startsWith("Squeeze");
    if (isNum(adxV) && adxV < 18 && squeeze && verdict !== "HOLD" && Math.abs(score) < STRONG_AT) {
        towardHold(`No trend (ADX ${adxV.toFixed(0)}) and the bands are squeezed — I wait for the break instead of guessing it.`);
    }
    if (isLong() && htfBias <= -0.5) towardHold("The higher timeframes are in a downtrend — a long here is a counter-trend trade, so it is graded down.");
    if (isShort() && htfBias >= 0.5) towardHold("The higher timeframes are in an uptrend — a short here is a counter-trend trade, so it is graded down.");
    const strongLeader = selfIsLeader ? undefined : usable.find((l) => (l.corr as number) >= 0.6 && Math.abs(l.trendScore) >= 0.5);
    if (strongLeader && isLong() && strongLeader.trendScore < 0) towardHold(`${strongLeader.name} is in a downtrend and this moves with it (${(strongLeader.corr as number).toFixed(2)}) — alt longs rarely work while the leader is falling.`);
    if (strongLeader && isShort() && strongLeader.trendScore > 0) towardHold(`${strongLeader.name} is in an uptrend and this moves with it (${(strongLeader.corr as number).toFixed(2)}) — shorting against the leader is low-odds.`);

    // Trade plan
    const e9 = ctx.e9[i];
    const e21 = ctx.e21[i];
    const plan: TradePlan = { side: "none", entryLow: null, entryHigh: null, stop: null, target1: null, target2: null, riskPct: null, rr1: null, rr2: null, breakoutAbove: null, breakdownBelow: null, note: "" };
    let hi20 = -Infinity;
    let lo20 = Infinity;
    for (let k = Math.max(0, i - 20); k < i; k++) {
        hi20 = Math.max(hi20, ctx.high[k]);
        lo20 = Math.min(lo20, ctx.low[k]);
    }
    const buildLong = () => {
        const swing = confirmedPivots(ctx, i, "low", 40).filter((p) => p.price < price).slice(-1)[0]?.price;
        const base = Math.min(isNum(swing) ? swing : price - 1.5 * a, isNum(e21) && e21 < price ? e21 : Infinity);
        const risk = clamp(price - (base - 0.3 * a), 1.0 * a, 2.5 * a);
        const stop = price - risk;
        const t1 = lv.resistance.find((r) => r - price >= 1.2 * risk) ?? price + 1.5 * risk;
        const t2 = lv.resistance.find((r) => r > t1 && r - price >= 2.5 * risk) ?? price + 3 * risk;
        Object.assign(plan, {
            side: "long",
            entryHigh: price,
            entryLow: Math.max(price - 0.6 * a, isNum(e9) ? Math.min(price, e9) : price - 0.6 * a),
            stop,
            target1: t1,
            target2: t2,
            riskPct: (risk / price) * 100,
            rr1: (t1 - price) / risk,
            rr2: (t2 - price) / risk,
        });
        return { risk, nearest: lv.resistance[0] };
    };
    const buildShort = () => {
        const swing = confirmedPivots(ctx, i, "high", 40).filter((p) => p.price > price).slice(-1)[0]?.price;
        const base = Math.max(isNum(swing) ? swing : price + 1.5 * a, isNum(e21) && e21 > price ? e21 : -Infinity);
        const risk = clamp(base + 0.3 * a - price, 1.0 * a, 2.5 * a);
        const stop = price + risk;
        const t1 = lv.support.find((s) => price - s >= 1.2 * risk) ?? price - 1.5 * risk;
        const t2 = lv.support.find((s) => s < t1 && price - s >= 2.5 * risk) ?? price - 3 * risk;
        Object.assign(plan, {
            side: "short",
            entryLow: price,
            entryHigh: Math.min(price + 0.6 * a, isNum(e9) ? Math.max(price, e9) : price + 0.6 * a),
            stop,
            target1: t1,
            target2: Math.max(t2, price * 0.02),
            riskPct: (risk / price) * 100,
            rr1: (price - t1) / risk,
            rr2: (price - Math.max(t2, price * 0.02)) / risk,
        });
        return { risk, nearest: lv.support[0] };
    };

    if (isLong()) {
        const { risk, nearest } = buildLong();
        if (verdict === "BUY" && isNum(nearest) && nearest - price < risk) {
            towardHold(`Resistance at ${fmt(nearest)} is less than one unit of risk away — not enough room to pay for the stop. Better to buy the break above it or a pullback.`);
        }
    } else if (isShort()) {
        const { risk, nearest } = buildShort();
        if (verdict === "SELL" && isNum(nearest) && price - nearest < risk) {
            towardHold(`Support at ${fmt(nearest)} is less than one unit of risk away — not enough room to pay for the stop. Better to sell the break below it or a bounce.`);
        }
    }
    if (verdict === "HOLD") {
        Object.assign(plan, { side: "none", entryLow: null, entryHigh: null, stop: null, target1: null, target2: null, riskPct: null, rr1: null, rr2: null });
        plan.breakoutAbove = lv.resistance[0] ?? (Number.isFinite(hi20) ? hi20 : null);
        plan.breakdownBelow = lv.support[0] ?? (Number.isFinite(lo20) ? lo20 : null);
        plan.note = `No trade. A ${timeframe} close above ${fmt(plan.breakoutAbove)} on rising volume would set up a long; a close below ${fmt(plan.breakdownBelow)} would set up a short.`;
        // Pull the blended score into the HOLD band if a veto moved the verdict.
        if (Math.abs(score) >= BUY_AT) score = sign(score) * (BUY_AT - 1);
    } else if (plan.side === "long") {
        plan.note = `Buy between ${fmt(plan.entryLow)} and ${fmt(plan.entryHigh)} — ideally on a dip toward the EMA 9. Invalidation is a ${timeframe} close below ${fmt(plan.stop)} (${(plan.riskPct as number).toFixed(1)}% risk). First objective ${fmt(plan.target1)} (${(plan.rr1 as number).toFixed(1)}R): take part off and move the stop to entry. Second objective ${fmt(plan.target2)}.`;
    } else {
        plan.note = `Sell or stay out between ${fmt(plan.entryLow)} and ${fmt(plan.entryHigh)} — ideally on a bounce toward the EMA 9. Invalidation is a ${timeframe} close above ${fmt(plan.stop)} (${(plan.riskPct as number).toFixed(1)}% risk). First objective ${fmt(plan.target1)} (${(plan.rr1 as number).toFixed(1)}R); second ${fmt(plan.target2)}.`;
    }

    // Projection
    const sigma = a * Math.sqrt(hz.bars);
    const expected = price + (score / 100) * 0.5 * sigma;
    const projection = { horizonBars: hz.bars, horizonLabel: hz.label, expected, low: Math.max(expected - 0.8 * sigma, price * 0.01), high: expected + 0.8 * sigma, atr: a, atrPct: (a / price) * 100 };

    // Backtest
    const bt = backtest(ctx, hz.test, fmt);

    // Confidence: size of the edge, how much of the evidence agrees, and how the score has done here.
    const side = sign(score);
    const totalW = concepts.reduce((s, c) => s + c.weight, 0) || 1;
    const agree = side === 0 ? concepts.filter((c) => Math.abs(c.score) < 0.25).reduce((s, c) => s + c.weight, 0) / totalW : concepts.filter((c) => sign(c.score) === side && Math.abs(c.score) >= 0.25).reduce((s, c) => s + c.weight, 0) / totalW;
    let confidence = 38 + Math.abs(score) * 0.45 + agree * 22;
    // Edge = how much better than "any bar" the score's own signals did on this instrument.
    const hit = side > 0 ? bt.longHitRate : side < 0 ? bt.shortHitRate : null;
    const samples = side > 0 ? bt.longSignals : bt.shortSignals;
    const base = bt.baselineUpRate == null ? null : side > 0 ? bt.baselineUpRate : 100 - bt.baselineUpRate;
    if (hit != null && base != null && samples >= 15) confidence += clamp((hit - base) * 0.6, -12, 8);
    if (adjustments.length) confidence -= 6;
    confidence = Math.round(clamp(confidence, 25, 88));

    // Narrative
    const g = (name: ConceptGroup) => groups.find((x) => x.group === name)?.score ?? 0;
    const word = (s: number, pos: string, neg: string, flat: string) => (s > 20 ? pos : s < -20 ? neg : flat);
    const top = (group: ConceptGroup) =>
        concepts
            .filter((c) => c.group === group)
            .sort((x, y) => Math.abs(y.weight * y.score) - Math.abs(x.weight * x.score))
            .slice(0, 2)
            .map((c) => c.note)
            .filter(Boolean)
            .join(" ");

    const leaderNote = selfIsLeader && usable.length
        ? `${symbol.replace(/^\^/, "")} leads its market: the rest follow it, so its own chart carries the weight. ${usable.map((l) => `${l.name} is ${l.trendLabel === "Range" ? "ranging" : l.trendLabel === "Uptrend" ? "in an uptrend" : "in a downtrend"}`).join(" and ")}, which ${sign(leaderBias) === sign(techScore) && Math.abs(leaderBias) > 0.3 ? "confirms" : "does not confirm"} the move.`
        : !leaders.length
        ? type === "crypto"
            ? `${symbol} is itself a market leader; the alts follow it, not the other way round.`
            : "No benchmark comparison available."
        : usable.length === 0
          ? "Not enough overlapping history to measure the link to the market leaders."
          : influence >= 0.6
            ? `This is a follower: it moves ${influence.toFixed(2)} with the leaders on ${timeframe} bars, so their direction matters as much as its own chart. ${leaderBias > 0.3 ? "Right now they are a tailwind." : leaderBias < -0.3 ? "Right now they are a headwind." : "Right now they are neutral."}`
            : influence >= 0.35
              ? `Partly tied to the leaders (${influence.toFixed(2)}): it will not escape a sharp move in them, but its own chart carries most of the weight.`
              : `Trading on its own story (${influence.toFixed(2)} link to the leaders) — the leaders are given little weight here.`;

    const headline =
        verdict === "HOLD"
            ? adjustments.length
                ? "HOLD — there is a lean, but the conditions for a clean trade are not met."
                : "HOLD — the evidence is mixed; no edge worth risking money on."
            : `${verdict} — ${word(g("Trend"), "trend is up", "trend is down", "trend is flat")}, ${word(g("Momentum"), "momentum agrees", "momentum is negative", "momentum is neutral")}${higher.length ? `, higher timeframes ${htfBias > 0.3 ? "support it" : htfBias < -0.3 ? "oppose it" : "are neutral"}` : ""}${usable.length ? `, leaders ${leaderBias > 0.3 ? "are a tailwind" : leaderBias < -0.3 ? "are a headwind" : "are neutral"}` : ""}.`;

    const notes: string[] = [
        `Trend (${g("Trend").toFixed(0)}): ${top("Trend")}`,
        `Momentum (${g("Momentum").toFixed(0)}): ${top("Momentum")}`,
        `Volume and volatility: ${[top("Volume"), top("Volatility")].filter(Boolean).join(" ")}`,
        `Structure (${g("Structure").toFixed(0)}): ${top("Structure")}`,
        higher.length
            ? `Higher timeframes: ${higher.map((h) => `${h.timeframe} ${h.label.toLowerCase()}`).join(", ")}. ${htfBias > 0.3 ? "The bigger picture backs longs; I trade pullbacks, not reversals." : htfBias < -0.3 ? "The bigger picture is down; any long is a short-term trade only." : "The bigger picture is undecided, so I keep targets modest."}`
            : "",
        leaderNote,
        `Risk: one ATR on this timeframe is ${fmt(a)} (${((a / price) * 100).toFixed(2)}%). Risk a fixed fraction of capital per idea — 1% is standard — and let the stop distance set the size, never the other way round.`,
    ].filter(Boolean);

    const invalidation: string[] = [];
    if (plan.side === "long") {
        invalidation.push(`A ${timeframe} close below ${fmt(plan.stop)} — the plan is wrong, exit without debate.`);
        invalidation.push("EMA 9 crossing back under EMA 21, or RSI losing 45.");
        if (!selfIsLeader && usable.some((l) => (l.corr as number) >= 0.6)) invalidation.push(`${usable[0].name} rolling over on ${timeframe} — followers fall harder than the leader.`);
    } else if (plan.side === "short") {
        invalidation.push(`A ${timeframe} close above ${fmt(plan.stop)} — the plan is wrong, cover without debate.`);
        invalidation.push("EMA 9 crossing back over EMA 21, or RSI reclaiming 55.");
        if (!selfIsLeader && usable.some((l) => (l.corr as number) >= 0.6)) invalidation.push(`${usable[0].name} turning up on ${timeframe} — shorts in followers get squeezed first.`);
    } else {
        if (isNum(plan.breakoutAbove)) invalidation.push(`A ${timeframe} close above ${fmt(plan.breakoutAbove)} with volume turns this into a long setup.`);
        if (isNum(plan.breakdownBelow)) invalidation.push(`A ${timeframe} close below ${fmt(plan.breakdownBelow)} turns this into a short setup.`);
        invalidation.push("ADX rising through 25 would mean a trend has started — follow it.");
    }

    return {
        symbol,
        type,
        timeframe,
        price,
        asOf: bars[i].time,
        bars: ctx.n,
        verdict,
        score: Math.round(score),
        techScore: Math.round(techScore),
        confidence,
        headline,
        weights: { technical: wT, higherTimeframes: wH, leaders: wL },
        concepts,
        groups,
        timeframes: [primaryRead, ...higher],
        leaders,
        leaderBias,
        leaderNote,
        plan,
        projection,
        levels: {
            support: lv.support.slice(0, 3),
            resistance: lv.resistance.slice(0, 3),
            ema9: isNum(e9) ? e9 : null,
            ema21: isNum(e21) ? e21 : null,
            ema50: isNum(ctx.e50[i]) ? ctx.e50[i] : null,
            ema200: isNum(ctx.e200[i]) ? ctx.e200[i] : null,
            vwap: isNum(ctx.vwap[i]) ? ctx.vwap[i] : null,
            supertrend: isNum(ctx.sup.line[i]) ? ctx.sup.line[i] : null,
        },
        backtest: bt,
        adjustments,
        notes,
        invalidation,
    };
}
