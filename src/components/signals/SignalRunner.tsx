"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useMarketList } from "@/hooks/useMarket";
import { useRunSignal } from "@/hooks/useSignals";
import { TIMEFRAMES } from "@/lib/market/signal";
import type { AssetType } from "@/lib/market/types";
import type { SignalResult } from "@/lib/market/signal";

/** Symbol + type + horizon form that runs the confluence engine. */
export function SignalRunner({
    defaultType = "stock",
    defaultSymbol,
    lockSymbol,
    onResult,
    compact,
}: {
    defaultType?: AssetType;
    defaultSymbol?: string;
    lockSymbol?: boolean;
    onResult?: (r: SignalResult, symbol: string) => void;
    compact?: boolean;
}) {
    const [type, setType] = useState<AssetType>(defaultType);
    const [symbol, setSymbol] = useState(defaultSymbol ?? (defaultType === "stock" ? "RELIANCE" : "BTC"));
    const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>(type === "stock" ? "1d" : "4h");
    const list = useMarketList(type);
    const run = useRunSignal();
    const listId = useId();
    const inputId = useId();

    const suggestions = useMemo(() => (list.data?.items ?? []).slice(0, 200), [list.data]);
    const price = suggestions.find((s) => s.symbol === symbol.toUpperCase())?.current_price;

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        const s = symbol.trim().toUpperCase();
        if (!s) return;
        run.mutate(
            { symbol: s, type, timeframe, currentPrice: price },
            { onSuccess: ({ result }) => onResult?.(result, s) },
        );
    };

    return (
        <form onSubmit={submit} className={compact ? "flex flex-col gap-3" : "flex flex-col gap-3 lg:flex-row lg:items-end"} aria-busy={run.isPending}>
            {!lockSymbol && (
                <div className="flex flex-col gap-1.5">
                    <span className="label">Market</span>
                    <Segmented
                        label="Asset type"
                        value={type}
                        options={[
                            { value: "stock", label: "NSE" },
                            { value: "crypto", label: "Crypto" },
                        ]}
                        onChange={(v) => {
                            setType(v);
                            setSymbol(v === "stock" ? "RELIANCE" : "BTC");
                            setTimeframe(v === "stock" ? "1d" : "4h");
                        }}
                    />
                </div>
            )}
            {!lockSymbol && (
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <label htmlFor={inputId} className="label">
                        Symbol
                    </label>
                    <input
                        id={inputId}
                        list={listId}
                        value={symbol}
                        onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                        autoComplete="off"
                        spellCheck={false}
                        className="num h-9 w-full rounded-sm border border-input bg-surface px-3 text-sm uppercase focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                        placeholder={type === "stock" ? "e.g. TCS" : "e.g. SOL"}
                    />
                    <datalist id={listId}>
                        {suggestions.map((s) => (
                            <option key={s.symbol} value={s.symbol}>
                                {s.name}
                            </option>
                        ))}
                    </datalist>
                </div>
            )}
            <div className="flex flex-col gap-1.5">
                <span className="label">Horizon</span>
                <Segmented label="Signal horizon" value={timeframe} options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} onChange={setTimeframe} />
            </div>
            <Button type="submit" variant="primary" disabled={run.isPending} className="lg:w-40">
                {run.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                {run.isPending ? "Analysing…" : "Run analysis"}
            </Button>
            {run.isPending && (
                <p className="text-[11px] text-muted-foreground lg:hidden" role="status">
                    Fetching ~400 candles and running eight models. Usually 3–10 s; longer when the Python engine is online.
                </p>
            )}
        </form>
    );
}
