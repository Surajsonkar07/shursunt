"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Cpu, Loader2, Play } from "lucide-react";
import { Panel } from "@/components/terminal/Panel";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { DataState, LiveDot } from "@/components/terminal/DataState";
import { SideBadge, ConfidenceBar } from "./SignalReport";
import { fmtPrice } from "@/lib/format";
import { normaliseSide } from "@/lib/market/signal";

interface EngineResult {
    pair: string;
    prediction: string;
    current_price: number;
    target_price: number;
    confidence: number;
    stop_loss: number;
    take_profit: number;
    visual_patterns: string[];
    visual_momentum: number;
    models?: { lstm?: { direction: number; confidence: number }; xgboost?: { direction: number; confidence: number }; ensemble_score?: number };
    indicators?: { rsi: number; macd_diff: number; above_ema: boolean; adx: number };
}

const dir = (d?: number) => (d == null ? "—" : d > 0 ? "Up" : d < 0 ? "Down" : "Flat");

/** Direct access to the Python FastAPI engine (ai_engine/main.py) for crypto pairs. */
export function EnginePanel() {
    const [symbol, setSymbol] = useState("BTC");
    const [tf, setTf] = useState<"1h" | "4h" | "1d">("4h");
    const ping = useQuery({
        queryKey: ["engine-ping"],
        queryFn: async () => (await fetch("/api/engine")).json() as Promise<{ url: string; online: boolean; detail?: string }>,
        refetchInterval: 60_000,
    });
    const run = useMutation({
        mutationFn: async () => {
            const res = await fetch("/api/engine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, timeframe: tf }) });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            return json.result as EngineResult;
        },
    });

    const online = ping.data?.online;
    const r = run.data;

    return (
        <Panel
            title={
                <span className="inline-flex items-center gap-2">
                    <Cpu className="size-4 text-accent" aria-hidden /> Python engine
                </span>
            }
            subtitle="LSTM + XGBoost + OpenCV chart reading, trained per request"
            actions={<LiveDot state={ping.isLoading ? "stale" : online ? "live" : "off"} label={ping.isLoading ? "checking" : online ? "online" : "offline"} />}
        >
            {!ping.isLoading && !online ? (
                <DataState kind="offline" title="Engine not running">
                    <p>
                        Signals still work — they use the built-in TypeScript models. To add the Python ensemble, start it next to the app:
                    </p>
                    <pre className="num mt-2 overflow-x-auto rounded-sm border bg-surface-2 p-2 text-[11px] leading-relaxed text-foreground">
{`cd ai_engine
pip install -r requirements.txt
python main.py   # serves :8000`}
                    </pre>
                    <p className="mt-2">
                        Expected at <code className="num text-foreground">{ping.data?.url ?? "http://localhost:8000"}</code>. Set <code className="num text-foreground">AI_ENGINE_URL</code> if it runs elsewhere.
                    </p>
                </DataState>
            ) : (
                <div className="space-y-3 p-3 sm:p-4">
                    <form
                        className="flex flex-wrap items-end gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            run.mutate();
                        }}
                    >
                        <label className="flex flex-col gap-1">
                            <span className="label">Pair</span>
                            <span className="flex items-center rounded-sm border border-input bg-surface focus-within:border-primary">
                                <input
                                    value={symbol}
                                    onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                                    className="num h-9 w-20 bg-transparent px-2 text-sm outline-none"
                                    aria-label="Base asset"
                                />
                                <span className="num pr-2 text-xs text-faint">/USDT</span>
                            </span>
                        </label>
                        <div className="flex flex-col gap-1">
                            <span className="label">Candles</span>
                            <Segmented label="Engine timeframe" value={tf} options={[{ value: "1h", label: "1H" }, { value: "4h", label: "4H" }, { value: "1d", label: "1D" }]} onChange={setTf} />
                        </div>
                        <Button type="submit" size="md" disabled={run.isPending || !symbol}>
                            {run.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                            {run.isPending ? "Training…" : "Run"}
                        </Button>
                    </form>
                    {run.isPending && (
                        <p className="text-[12px] text-muted-foreground" role="status">
                            Training LSTM and XGBoost on 400 candles. This can take up to a minute.
                        </p>
                    )}
                    {run.isError && <p className="text-[12px] text-down">{(run.error as Error).message}</p>}
                    {r && (
                        <div className="space-y-3 border-t pt-3">
                            <div className="flex items-center gap-3">
                                <SideBadge side={normaliseSide(r.prediction)} />
                                <span className="num text-sm font-semibold">{r.pair}</span>
                                <span className="num ml-auto text-sm">{fmtPrice(r.current_price, "crypto")}</span>
                            </div>
                            <ConfidenceBar value={r.confidence * 100} side={normaliseSide(r.prediction)} />
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                                <dt className="text-muted-foreground">Target</dt>
                                <dd className="num text-right">{fmtPrice(r.target_price, "crypto")}</dd>
                                <dt className="text-muted-foreground">LSTM</dt>
                                <dd className="num text-right">
                                    {dir(r.models?.lstm?.direction)} · {Math.round(r.models?.lstm?.confidence ?? 0)}%
                                </dd>
                                <dt className="text-muted-foreground">XGBoost</dt>
                                <dd className="num text-right">
                                    {dir(r.models?.xgboost?.direction)} · {Math.round(r.models?.xgboost?.confidence ?? 0)}%
                                </dd>
                                <dt className="text-muted-foreground">Visual momentum</dt>
                                <dd className="num text-right">{r.visual_momentum.toFixed(2)}</dd>
                                {r.indicators && (
                                    <>
                                        <dt className="text-muted-foreground">RSI · ADX</dt>
                                        <dd className="num text-right">
                                            {r.indicators.rsi.toFixed(1)} · {r.indicators.adx.toFixed(1)}
                                        </dd>
                                    </>
                                )}
                            </dl>
                            {r.visual_patterns?.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {r.visual_patterns.map((p) => (
                                        <Badge key={p} tone="accent">
                                            {p.replace(/_/g, " ")}
                                        </Badge>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </Panel>
    );
}
