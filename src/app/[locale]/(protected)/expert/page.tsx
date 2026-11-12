import type { Metadata } from "next";
import { ExpertDesk } from "@/components/expert/ExpertDesk";

export const metadata: Metadata = {
    title: "Trader desk",
    description: "EMA 9/21/50/200, RSI, MACD, structure, volume, BTC/ETH influence and a final buy / hold / sell call with a trade plan.",
};

export default async function ExpertPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
    const sp = await searchParams;
    const type = sp.type === "stock" ? "stock" : sp.type === "crypto" ? "crypto" : undefined;
    return <ExpertDesk initialSymbol={sp.symbol} initialType={type} initialTimeframe={sp.timeframe} />;
}
