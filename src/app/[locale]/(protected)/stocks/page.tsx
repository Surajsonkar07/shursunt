import type { Metadata } from "next";
import { MarketDesk } from "@/components/market/MarketDesk";
import { getMarketList } from "@/lib/market/quotes";

export const metadata: Metadata = { title: "NSE equities", description: "NIFTY 50 live quotes, heatmap and the wider NSE universe." };
export const revalidate = 60;

export default async function StocksPage() {
    const stock = await getMarketList("stock");
    return <MarketDesk mode="stock" initialStock={stock} />;
}
