"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { CandleChart, type PriceLevel } from "@/components/terminal/CandleChart";
import { SignalRunner } from "./SignalRunner";
import { SignalReport } from "./SignalReport";
import { SignalHistory } from "./SignalHistory";
import { EnginePanel } from "./EnginePanel";
import { useRunSignal } from "@/hooks/useSignals";
import type { SignalResult } from "@/lib/market/signal";
import type { AssetType } from "@/lib/market/types";

export function levelsFor(r: SignalResult): PriceLevel[] {
    const out: PriceLevel[] = [];
    if (r.sr_analysis?.support) out.push({ price: r.sr_analysis.support, label: "S", tone: "muted" });
    if (r.sr_analysis?.resistance) out.push({ price: r.sr_analysis.resistance, label: "R", tone: "muted" });
    if (r.signal !== "HOLD") {
        if (r.stop_loss) out.push({ price: r.stop_loss, label: "Invalidation", tone: "down" });
        if (r.take_profit) out.push({ price: r.take_profit, label: "Objective", tone: "up" });
    }
    if (r.predicted_price) out.push({ price: r.predicted_price, label: "Target", tone: "primary" });
    return out;
}

export function SignalsWorkspace({ initialType, predict, timeframe }: { initialType: AssetType; predict?: string; timeframe?: string }) {
    const [result, setResult] = useState<{ r: SignalResult; symbol: string } | null>(null);
    const deepLink = useRunSignal();
    const fired = useRef(false);

    // Deep link: /predictions?predict=BTC&type=crypto&timeframe=4h
    useEffect(() => {
        if (fired.current || !predict) return;
        fired.current = true;
        deepLink.mutate(
            { symbol: predict.toUpperCase(), type: initialType, timeframe: timeframe || (initialType === "stock" ? "1d" : "4h") },
            { onSuccess: ({ result: r }) => setResult({ r, symbol: predict.toUpperCase() }) },
        );
        window.history.replaceState({}, "", window.location.pathname);
    }, [predict, initialType, timeframe, deepLink]);

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Analysis"
                title="Signals"
                description="Eight models vote on direction — technical ensemble, gradient-boosted trees, LSTM, support/resistance, volume profile, news sentiment, a chart-pattern CNN and, when it is running, the Python engine. A regime filter and a reward/risk check decide whether the call stays BUY/SELL or drops to HOLD."
            />

            <Panel title="Run analysis" bodyClassName="p-3 sm:p-4">
                <SignalRunner defaultType={initialType} onResult={(r, symbol) => setResult({ r, symbol })} />
                {deepLink.isPending && (
                    <p className="mt-3 text-[12px] text-muted-foreground" role="status">
                        Analysing {predict?.toUpperCase()}…
                    </p>
                )}
            </Panel>

            <AnimatePresence mode="wait">
                {result && (
                    <m.div
                        key={`${result.symbol}-${result.r.prediction_time}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="grid grid-cols-1 gap-4 xl:grid-cols-12"
                    >
                        <Panel title={`${result.symbol} · result`} className="xl:col-span-5">
                            <SignalReport r={result.r} symbol={result.symbol} />
                        </Panel>
                        <Panel title="Chart with model levels" subtitle="Dashed lines: target, objective, invalidation · dotted: support and resistance" className="xl:col-span-7">
                            <CandleChart
                                symbol={result.symbol}
                                type={result.r.type}
                                defaultInterval={
                                    result.r.timeframe === "5m" ||
                                    result.r.timeframe === "15m" ||
                                    result.r.timeframe === "30m" ||
                                    result.r.timeframe === "1h" ||
                                    result.r.timeframe === "4h" ||
                                    result.r.timeframe === "1d" ||
                                    result.r.timeframe === "1w"
                                        ? result.r.timeframe
                                        : "4h"
                                }
                                levels={levelsFor(result.r)}
                                emas={[9, 21, 50, 200]}
                            />
                        </Panel>
                    </m.div>
                )}
            </AnimatePresence>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="min-w-0 xl:col-span-8">
                    <SignalHistory initialType={initialType} />
                </div>
                <div className="min-w-0 xl:col-span-4">
                    <EnginePanel />
                </div>
            </div>
        </div>
    );
}
