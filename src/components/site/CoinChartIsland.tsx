"use client";

import { CandleChart } from "@/components/terminal/CandleChart";

export function CoinChartIsland({ symbol }: { symbol: string }) {
    return <CandleChart symbol={symbol} type="crypto" defaultInterval="1d" height={380} />;
}
