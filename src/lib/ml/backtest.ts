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
 * Overlapping neighbouring bars are counted independently; costs are ignored.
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
    /** average next-bar return % after the signal */
    avgReturnPct: number | null;
}

export interface BacktestEvaluation {
    index: number;
    side: "BUY" | "SELL" | "HOLD";
    /** core-model confidence 0–100 at that bar */
    confidence: number;
    /** realised next-bar return % */
    forwardPct: number;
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
    calibration: { bucket: string; signals: number; hitRate: number | null }[];
    /** per-model directional hit rates on this instrument */
    perModel: { id: string; label: string; signals: number; hitRate: number | null }[];
    note: string;
    evaluations: BacktestEvaluation[];
}

const CORE_WEIGHTS = { ensemble: 0.2, sequence: 0.15, sr: 0.15, volume: 0.13 } as const;
const CORE_SUM = CORE_WEIGHTS.ensemble + CORE_WEIGHTS.sequence + CORE_WEIGHTS.sr + CORE_WEIGHTS.volume;
const MAX_TESTED = 260;
const MIN_HISTORY = 90;
const DEADBAND = 0.05;

function pct(x: number, n: number): number | null {
    return n > 0 ? (x / n) * 100 : null;
}

export function runSignalsBacktest(data: MarketData, timeframe: string): SignalsBacktest | null {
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
        evaluations.push({ index: i, side, confidence: Math.round(conf * 10) / 10, forwardPct: Math.round(fwd * 1000) / 1000 });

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

    const sideStats = (sideName: "BUY" | "SELL"): BacktestSideStats => {
        const rows = evaluations.filter((e) => e.side === sideName);
        const hits = rows.filter((e) => (sideName === "BUY" ? e.forwardPct > 0 : e.forwardPct < 0)).length;
        return {
            signals: rows.length,
            hitRate: pct(hits, rows.length),
            avgReturnPct: rows.length ? rows.reduce((sum, e) => sum + e.forwardPct, 0) / rows.length : null,
        };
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
        const hits = rows.filter((e) => (e.side === "BUY" ? e.forwardPct > 0 : e.forwardPct < 0)).length;
        return { bucket: b.bucket, signals: rows.length, hitRate: pct(hits, rows.length) };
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
        note: "Walk-forward replay of the four deterministic core models (technical ensemble, sequence, S/R, volume) on closed bars of this instrument. Forest, CNN, sentiment and Python engine are not replayable bar-by-bar and are excluded. Overlapping bars counted independently; costs ignored; past performance does not guarantee future results.",
        evaluations,
    };
}
