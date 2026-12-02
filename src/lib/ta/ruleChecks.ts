import type { ExpertAnalysis } from "./expert";

export type RuleStatus = "pass" | "warn" | "fail";

export interface RuleGate {
    id: string;
    label: string;
    status: RuleStatus;
    detail: string;
}

export interface RuleCheckReport {
    gates: RuleGate[];
    passed: number;
    warnings: number;
    failed: number;
    /** True when no gate failed and verdict is directional (BUY/STRONG BUY/SELL/STRONG SELL). */
    actionable: boolean;
}

/**
 * Evaluates a Trader-desk ExpertAnalysis against six deterministic trade & risk rules:
 * 1. Chart consensus across the 20 technical checks
 * 2. Higher-timeframe alignment
 * 3. Market-leader tailwind / headwind
 * 4. Trader veto & chop rules
 * 5. Reward/risk & invalidation level
 * 6. Walk-forward historical edge on the instrument
 */
export function evaluateTradeRules(a: ExpertAnalysis): RuleCheckReport {
    const dir = a.score >= 18 ? 1 : a.score <= -18 ? -1 : 0;
    const bullishConcepts = a.concepts.filter((c) => c.score > 0.25).length;
    const bearishConcepts = a.concepts.filter((c) => c.score < -0.25).length;

    // 1. Chart consensus
    const chartGate: RuleGate =
        Math.abs(a.techScore) >= 18
            ? {
                  id: "chart-consensus",
                  label: "Chart consensus",
                  status: "pass",
                  detail: `Score ${a.techScore > 0 ? "+" : ""}${a.techScore} (${bullishConcepts} bullish, ${bearishConcepts} bearish of ${a.concepts.length})`,
              }
            : {
                  id: "chart-consensus",
                  label: "Chart consensus",
                  status: "warn",
                  detail: `Mixed score ${a.techScore > 0 ? "+" : ""}${a.techScore} (${bullishConcepts} bullish, ${bearishConcepts} bearish) — below ±18 threshold`,
              };

    // 2. Higher-timeframe alignment
    const higher = a.timeframes.filter((t) => !t.primary);
    const htfGate: RuleGate = (() => {
        if (higher.length === 0) {
            return { id: "higher-tf", label: "Higher timeframes", status: "warn", detail: "No higher timeframe bars available for comparison." };
        }
        const avgHtf = higher.reduce((s, t) => s + t.score, 0) / higher.length;
        const summary = higher.map((t) => `${t.timeframe} ${t.label.toLowerCase()}`).join(" · ");
        if (dir !== 0 && ((dir > 0 && avgHtf < -0.25) || (dir < 0 && avgHtf > 0.25))) {
            return { id: "higher-tf", label: "Higher timeframes", status: "fail", detail: `${summary} — opposes ${dir > 0 ? "long" : "short"} bias` };
        }
        if ((dir > 0 && avgHtf > 0.25) || (dir < 0 && avgHtf < -0.25) || (dir === 0 && Math.abs(avgHtf) > 0.35)) {
            return { id: "higher-tf", label: "Higher timeframes", status: "pass", detail: summary };
        }
        return { id: "higher-tf", label: "Higher timeframes", status: "warn", detail: `${summary} — mixed higher trend` };
    })();

    // 3. Market leader tailwind
    const leaderGate: RuleGate = (() => {
        if (a.leaders.length === 0) {
            return { id: "leaders", label: "Market leaders", status: "pass", detail: "Primary market leader — carries its own weight." };
        }
        const strongLeaders = a.leaders.filter((l) => (l.corr ?? 0) >= 0.45);
        if (strongLeaders.length === 0) {
            return {
                id: "leaders",
                label: "Market leaders",
                status: "pass",
                detail: `Low correlation to ${a.leaders.map((l) => l.symbol.replace(/^\^/, "")).join("/")}`,
            };
        }
        if (dir !== 0 && ((dir > 0 && a.leaderBias < -0.3) || (dir < 0 && a.leaderBias > 0.3))) {
            return {
                id: "leaders",
                label: "Market leaders",
                status: "fail",
                detail: `${strongLeaders.map((l) => `${l.symbol.replace(/^\^/, "")} ${l.trendLabel.toLowerCase()}`).join(" · ")} — headwind`,
            };
        }
        if ((dir > 0 && a.leaderBias > 0.3) || (dir < 0 && a.leaderBias < -0.3)) {
            return {
                id: "leaders",
                label: "Market leaders",
                status: "pass",
                detail: `${strongLeaders.map((l) => `${l.symbol.replace(/^\^/, "")} ${l.trendLabel.toLowerCase()}`).join(" · ")} — tailwind`,
            };
        }
        return {
            id: "leaders",
            label: "Market leaders",
            status: "warn",
            detail: `${strongLeaders.map((l) => `${l.symbol.replace(/^\^/, "")} ${l.trendLabel.toLowerCase()}`).join(" · ")} — neutral`,
        };
    })();

    // 4. Veto & chop rules
    const vetoGate: RuleGate =
        a.adjustments.length === 0
            ? { id: "veto-rules", label: "Veto & regime rules", status: "pass", detail: "No chop, counter-trend, or tight-level veto triggered." }
            : { id: "veto-rules", label: "Veto & regime rules", status: "fail", detail: a.adjustments[0] };

    // 5. Reward/risk & invalidation
    const rrGate: RuleGate =
        a.plan.side !== "none" && a.plan.stop != null && a.plan.rr1 != null
            ? a.plan.rr1 >= 1.2
                ? {
                      id: "risk-reward",
                      label: "Reward / risk",
                      status: "pass",
                      detail: `${a.plan.rr1.toFixed(1)}R to T1 (${a.plan.riskPct?.toFixed(1) ?? "—"}% stop risk)`,
                  }
                : {
                      id: "risk-reward",
                      label: "Reward / risk",
                      status: "fail",
                      detail: `Only ${a.plan.rr1.toFixed(1)}R to T1 — below 1.2R minimum`,
                  }
            : {
                  id: "risk-reward",
                  label: "Reward / risk",
                  status: "warn",
                  detail: "No active trade plan while verdict is HOLD.",
              };

    // 6. Walk-forward honesty check
    const bt = a.backtest;
    const btGate: RuleGate = (() => {
        const isShort = a.verdict.includes("SELL");
        const hit = isShort ? bt.shortHitRate : bt.longHitRate;
        const samples = isShort ? bt.shortSignals : bt.longSignals;
        const base = bt.baselineUpRate == null ? null : isShort ? 100 - bt.baselineUpRate : bt.baselineUpRate;
        if (hit == null || base == null || samples < 10) {
            return {
                id: "walk-forward",
                label: "Walk-forward edge",
                status: "warn",
                detail: `${samples} historical signals on ${a.bars} bars — too few to grade edge`,
            };
        }
        const edge = hit - base;
        return {
            id: "walk-forward",
            label: "Walk-forward edge",
            status: edge >= 0 ? "pass" : "warn",
            detail: `${hit.toFixed(0)}% hit rate vs ${base.toFixed(0)}% baseline (${edge >= 0 ? "+" : ""}${edge.toFixed(0)} pts, n=${samples})`,
        };
    })();

    const gates = [chartGate, htfGate, leaderGate, vetoGate, rrGate, btGate];
    const passed = gates.filter((g) => g.status === "pass").length;
    const warnings = gates.filter((g) => g.status === "warn").length;
    const failed = gates.filter((g) => g.status === "fail").length;

    return {
        gates,
        passed,
        warnings,
        failed,
        actionable: failed === 0 && a.verdict !== "HOLD",
    };
}

export interface NewsMoodSummary {
    total: number;
    bullish: number;
    bearish: number;
    neutral: number;
    avgScore: number;
    moodLabel: "Bullish" | "Bearish" | "Mixed";
}

/** Summarises sentiment counts and mean score across fetched headlines. */
export function summarizeNewsSentiment(
    items: readonly { sentiment_label: "BULLISH" | "BEARISH" | "NEUTRAL"; sentiment_score: number }[],
): NewsMoodSummary {
    if (items.length === 0) {
        return { total: 0, bullish: 0, bearish: 0, neutral: 0, avgScore: 0, moodLabel: "Mixed" };
    }
    let bullish = 0;
    let bearish = 0;
    let neutral = 0;
    let sum = 0;
    for (const item of items) {
        if (item.sentiment_label === "BULLISH") bullish++;
        else if (item.sentiment_label === "BEARISH") bearish++;
        else neutral++;
        sum += Number.isFinite(item.sentiment_score) ? item.sentiment_score : 0;
    }
    const avgScore = Number((sum / items.length).toFixed(2));
    const moodLabel = avgScore >= 0.1 || bullish > bearish + 2 ? "Bullish" : avgScore <= -0.1 || bearish > bullish + 2 ? "Bearish" : "Mixed";
    return { total: items.length, bullish, bearish, neutral, avgScore, moodLabel };
}
