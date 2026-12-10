/**
 * Walk-forward evaluation of the Signals core models on an instrument's own closed bars.
 *
 * For every historical bar i (closed bars only, no look-ahead — features use bars 0..i),
 * the four deterministic core models are evaluated exactly as the live route evaluates them:
 * technical ensemble, sequence (momentum) model, support/resistance, volume profile.
 * The gradient-boosted forest, CNN, sentiment and Python engine are excluded: they need
 * training or live data per bar and cannot be replayed honestly bar-by-bar in-process.
 * Their live votes therefore remain unbacktested — the UI says so.
 *
 * The forward outcome is the next bar of the same timeframe (the fetched timeframe *is*
 * the horizon), which matches how the live engine's models are trained/judged.
 * Overlapping neighbouring bars are counted independently. Net stats subtract an assumed
 * round-trip cost (crypto 0.10%, stocks 0.20% — labelled assumptions, not measured fills).
 *
 * Weight learning (split-half, no peeking): model weights are re-fit on the first half of
 * the replay (per-model hit rates → bounded factors), then both fixed and learned weights
 * are scored on the untouched second half. The live engine only adopts the learned weights
 * when they beat the fixed ones there by ≥1 point — otherwise it keeps the fixed weights.
 */
import { extractFeatures, type MarketData } from "./features";
import { advancedEnsemblePrediction } from "./gradient-boost";
import { sequencePrediction } from "./lstm-predictor";
import { analyzeSupportLines } from "./supportResistance";
import { analyzeVolume } from "@/lib/volumeProfile";

export interface BacktestSideStats {
    signals: number;
    /** % of directional signals whose next-bar move agreed, 0–100; null when no signals */
    hitRate: number | null;
    /** average next-bar return % after the signal (raw price change) */
    avgReturnPct: number | null;
    /** % of signals still profitable after the assumed round-trip cost */
    netHitRate: number | null;
    /** average earned return % after cost (side-aware: BUY +fwd, SELL −fwd, minus cost) */
    netAvgReturnPct: number | null;
}

export interface BacktestEvaluation {
    index: number;
    side: "BUY" | "SELL" | "HOLD";
    /** core-model confidence 0–100 at that bar */
    confidence: number;
    /** realised next-bar return % */
    forwardPct: number;
    /** raw direction (-1…1) of each core model at that bar, for weight learning */
    dirs: Record<string, number>;
    /** ADX at that bar (regime split) */
    adx: number;
}

export interface WeightLearningInfo {
    /** true when learned weights beat fixed weights on the held-out second half */
    applied: boolean;
    /** per-model factors learned from the first half (1 = unchanged), keyed by model id */
    factors: Record<string, number>;
    fixedWeights: Record<string, number>;
    learnedWeights: Record<string, number>;
    secondHalf: {
        bars: number;
        baselineUpRate: number | null;
        fixed: { signals: number; hitRate: number | null };
        learned: { signals: number; hitRate: number | null };
    };
}

export interface RegimeStats {
    trending: { signals: number; hitRate: number | null };
    ranging: { signals: number; hitRate: number | null };
    choppy: { signals: number; hitRate: number | null };
}

export interface SignalsBacktest {
    horizonBars: number;
    barsTested: number;
    buy: BacktestSideStats;
    sell: BacktestSideStats;
    /** % of all tested bars whose next bar rose — the "always long" baseline */
    baselineUpRate: number | null;
    /** average next-bar return % over all tested bars */
    alwaysLongAvgReturnPct: number | null;
    /** confidence buckets → realised hit rate (calibration check) */
    calibration: { bucket: string; min: number; max: number; signals: number; hitRate: number | null }[];
    /** per-model directional hit rates on this instrument */
    perModel: { id: string; label: string; signals: number; hitRate: number | null }[];
    /** assumed round-trip cost % subtracted in net stats */
    costPct: number;
    /** directional hit rates split by ADX regime at the signal bar */
    regimeStats: RegimeStats;
    /** split-half weight learning result */
    weightLearning: WeightLearningInfo;
    note: string;
    evaluations: BacktestEvaluation[];
}

/**
 * Map a core-model confidence to its historically realised hit rate in the same bucket,
 * shrunk toward 50% by sample size (n/(n+30)). Null when no bucket has data.
 */
export function calibrateConfidence(
    confidence: number,
    calibration: { min: number; max: number; signals: number; hitRate: number | null }[],
): number | null {
    const usable = calibration.filter((c) => c.hitRate != null && c.signals > 0);
    if (!usable.length) return null;
    const b = usable.find((c) => confidence >= c.min && confidence < c.max) ?? usable[usable.length - 1];
    const shrink = b.signals / (b.signals + 30);
    return Math.round((50 + ((b.hitRate as number) - 50) * shrink) * 10) / 10;
}

const CORE_WEIGHTS = { ensemble: 0.2, sequence: 0.15, sr: 0.15, volume: 0.13 } as const;
const CORE_SUM = CORE_WEIGHTS.ensemble + CORE_WEIGHTS.sequence + CORE_WEIGHTS.sr + CORE_WEIGHTS.volume;
const MAX_TESTED = 260;
const MIN_HISTORY = 90;
const DEADBAND = 0.05;

function pct(x: number, n: number): number | null {
    return n > 0 ? (x / n) * 100 : null;
}

const MODEL_IDS = ["technical_ensemble", "sequence", "support_resistance", "volume_profile"] as const;
const FIXED_BY_ID: Record<string, number> = {
    technical_ensemble: CORE_WEIGHTS.ensemble,
    sequence: CORE_WEIGHTS.sequence,
    support_resistance: CORE_WEIGHTS.sr,
    volume_profile: CORE_WEIGHTS.volume,
};

export function runSignalsBacktest(data: MarketData, timeframe: string, assetType: "stock" | "crypto" = "crypto"): SignalsBacktest | null {
    const costPct = assetType === "crypto" ? 0.1 : 0.2;
    const n = data.close.length;
    const horizonBars = 1;
    const end = n - 1 - horizonBars;
    const start = Math.max(MIN_HISTORY, end - MAX_TESTED + 1);
    if (end < start || n < MIN_HISTORY + horizonBars + 1) return null;

    const evaluations: BacktestEvaluation[] = [];
    const modelStats: Record<string, { signals: number; hits: number; label: string }> = {
        technical_ensemble: { signals: 0, hits: 0, label: "Technical ensemble" },
        sequence: { signals: 0, hits: 0, label: "Sequence model" },
        support_resistance: { signals: 0, hits: 0, label: "Support / resistance" },
        volume_profile: { signals: 0, hits: 0, label: "Volume profile" },
    };
    let ups = 0;
    let fwdSum = 0;

    const slice = (len: number): MarketData => ({
        close: data.close.slice(0, len),
        high: data.high.slice(0, len),
        low: data.low.slice(0, len),
        volume: data.volume.slice(0, len),
        open: (data.open ?? data.close).slice(0, len),
    });

    for (let i = start; i <= end; i++) {
        const s = slice(i + 1);
        const feats = extractFeatures(s);
        const ens = advancedEnsemblePrediction(feats, timeframe);
        const seq = sequencePrediction(s.close, s);
        const sr = analyzeSupportLines(s.close, s.high, s.low, feats.atr14);
        const vol = analyzeVolume(s.close, s.high, s.low, s.volume, sr.supportLevel, feats.atr14);

        const dir =
            (ens.direction * CORE_WEIGHTS.ensemble +
                seq.prediction * CORE_WEIGHTS.sequence +
                sr.direction * CORE_WEIGHTS.sr +
                vol.direction * CORE_WEIGHTS.volume) /
            CORE_SUM;
        const conf =
            (ens.confidence * CORE_WEIGHTS.ensemble +
                seq.confidence * CORE_WEIGHTS.sequence +
                sr.confidence * CORE_WEIGHTS.sr +
                vol.confidence * CORE_WEIGHTS.volume) /
            CORE_SUM;

        const fwd = (data.close[i + horizonBars] / data.close[i] - 1) * 100;
        const side = dir > DEADBAND ? "BUY" : dir < -DEADBAND ? "SELL" : "HOLD";
        evaluations.push({
            index: i,
            side,
            confidence: Math.round(conf * 10) / 10,
            forwardPct: Math.round(fwd * 1000) / 1000,
            dirs: {
                technical_ensemble: ens.direction,
                sequence: seq.prediction,
                support_resistance: sr.direction,
                volume_profile: vol.direction,
            },
            adx: feats.adx,
        });

        if (fwd > 0) ups++;
        fwdSum += fwd;

        // Per-model leans with the same 0.1 deadband the live vote counter uses.
        const leans: [string, number][] = [
            ["technical_ensemble", ens.direction],
            ["sequence", seq.prediction],
            ["support_resistance", sr.direction],
            ["volume_profile", vol.direction],
        ];
        if (fwd !== 0) {
            for (const [id, d] of leans) {
                if (Math.abs(d) < 0.1) continue;
                modelStats[id].signals++;
                if (Math.sign(d) === Math.sign(fwd)) modelStats[id].hits++;
            }
        }
    }

    if (!evaluations.length) return null;

    const earned = (e: BacktestEvaluation, sideName: "BUY" | "SELL") => (sideName === "BUY" ? e.forwardPct : -e.forwardPct);
    const sideStats = (sideName: "BUY" | "SELL"): BacktestSideStats => {
        const rows = evaluations.filter((e) => e.side === sideName);
        const hits = rows.filter((e) => earned(e, sideName) > 0).length;
        const netHits = rows.filter((e) => earned(e, sideName) - costPct > 0).length;
        return {
            signals: rows.length,
            hitRate: pct(hits, rows.length),
            avgReturnPct: rows.length ? rows.reduce((sum, e) => sum + e.forwardPct, 0) / rows.length : null,
            netHitRate: pct(netHits, rows.length),
            netAvgReturnPct: rows.length ? rows.reduce((sum, e) => sum + earned(e, sideName) - costPct, 0) / rows.length : null,
        };
    };

    // Directional hit rates split by ADX regime at the signal bar.
    const regimeOf = (adx: number): keyof RegimeStats => (adx > 25 ? "trending" : adx < 20 ? "choppy" : "ranging");
    const regimeStats: RegimeStats = {
        trending: { signals: 0, hitRate: null },
        ranging: { signals: 0, hitRate: null },
        choppy: { signals: 0, hitRate: null },
    };
    {
        const hits: Record<keyof RegimeStats, number> = { trending: 0, ranging: 0, choppy: 0 };
        for (const e of evaluations) {
            if (e.side === "HOLD") continue;
            const r = regimeOf(e.adx);
            regimeStats[r].signals++;
            if (earned(e, e.side) > 0) hits[r]++;
        }
        (Object.keys(regimeStats) as (keyof RegimeStats)[]).forEach((r) => {
            regimeStats[r].hitRate = pct(hits[r], regimeStats[r].signals);
        });
    }

    // --- Split-half weight learning (learn on first half, judge on untouched second half) ---
    const modelHitOn = (rows: BacktestEvaluation[], id: string): { signals: number; hitRate: number | null } => {
        let signals = 0;
        let hits = 0;
        for (const e of rows) {
            const d = e.dirs[id] ?? 0;
            if (e.forwardPct === 0 || Math.abs(d) < 0.1) continue;
            signals++;
            if (Math.sign(d) === Math.sign(e.forwardPct)) hits++;
        }
        return { signals, hitRate: pct(hits, signals) };
    };
    const clamp01 = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const half = Math.floor(evaluations.length / 2);
    const firstHalf = evaluations.slice(0, half);
    const secondHalf = evaluations.slice(half);
    const factors: Record<string, number> = {};
    const learnedRaw: Record<string, number> = {};
    for (const id of MODEL_IDS) {
        const st = modelHitOn(firstHalf, id);
        let factor = 1;
        if (st.hitRate != null && st.signals >= 40) {
            const edge = (st.hitRate - 50) / 100;
            const shrink = Math.min(1, st.signals / 60);
            factor = clamp01(Math.exp(2 * edge * shrink), 0.3, 2.5);
        }
        factors[id] = Math.round(factor * 1000) / 1000;
        learnedRaw[id] = FIXED_BY_ID[id] * factor;
    }
    const learnedSum = MODEL_IDS.reduce((s, id) => s + learnedRaw[id], 0) || CORE_SUM;
    const learnedWeights: Record<string, number> = Object.fromEntries(MODEL_IDS.map((id) => [id, (learnedRaw[id] / learnedSum) * CORE_SUM]));
    const combinedStatsOn = (rows: BacktestEvaluation[], weights: Record<string, number>): { signals: number; hitRate: number | null } => {
        let signals = 0;
        let hits = 0;
        for (const e of rows) {
            const dir2 = MODEL_IDS.reduce((s, id) => s + weights[id] * (e.dirs[id] ?? 0), 0) / CORE_SUM;
            const side2 = dir2 > DEADBAND ? "BUY" : dir2 < -DEADBAND ? "SELL" : "HOLD";
            if (side2 === "HOLD") continue;
            signals++;
            if (earned(e, side2) > 0) hits++;
        }
        return { signals, hitRate: pct(hits, signals) };
    };
    const fixedSecond = combinedStatsOn(secondHalf, FIXED_BY_ID);
    const learnedSecond = combinedStatsOn(secondHalf, learnedWeights);
    const weightLearning: WeightLearningInfo = {
        applied:
            learnedSecond.hitRate != null &&
            fixedSecond.hitRate != null &&
            learnedSecond.hitRate >= fixedSecond.hitRate + 1 &&
            learnedSecond.signals >= 20,
        factors,
        fixedWeights: { ...FIXED_BY_ID },
        learnedWeights,
        secondHalf: {
            bars: secondHalf.length,
            baselineUpRate: pct(secondHalf.filter((e) => e.forwardPct > 0).length, secondHalf.length),
            fixed: fixedSecond,
            learned: learnedSecond,
        },
    };

    const buckets: { bucket: string; min: number; max: number }[] = [
        { bucket: "<50", min: 0, max: 50 },
        { bucket: "50–60", min: 50, max: 60 },
        { bucket: "60–70", min: 60, max: 70 },
        { bucket: "70–80", min: 70, max: 80 },
        { bucket: "80+", min: 80, max: 101 },
    ];
    const calibration = buckets.map((b) => {
        const rows = evaluations.filter((e) => e.side !== "HOLD" && e.confidence >= b.min && e.confidence < b.max);
        const hits = rows.filter((e) => earned(e, e.side as "BUY" | "SELL") > 0).length;
        return { bucket: b.bucket, min: b.min, max: b.max, signals: rows.length, hitRate: pct(hits, rows.length) };
    });

    return {
        horizonBars,
        barsTested: evaluations.length,
        buy: sideStats("BUY"),
        sell: sideStats("SELL"),
        baselineUpRate: pct(ups, evaluations.length),
        alwaysLongAvgReturnPct: fwdSum / evaluations.length,
        calibration,
        perModel: Object.entries(modelStats).map(([id, m]) => ({
            id,
            label: m.label,
            signals: m.signals,
            hitRate: pct(m.hits, m.signals),
        })),
        costPct,
        regimeStats,
        weightLearning,
        note: `Walk-forward replay of the four deterministic core models (technical ensemble, sequence, S/R, volume) on closed bars of this instrument. Forest, CNN, sentiment and Python engine are not replayable bar-by-bar and are excluded. Overlapping bars counted independently. Net stats subtract an assumed ${costPct.toFixed(2)}% round-trip cost. Model weights are re-learned on the first half and only trusted if they beat the fixed weights on the untouched second half. Past performance does not guarantee future results.`,
        evaluations,
    };
}
