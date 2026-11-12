import type { Metadata } from "next";
import { MarketDesk } from "@/components/market/MarketDesk";
import { getMarketList } from "@/lib/market/quotes";

export const metadata: Metadata = { title: "Screener", description: "Sortable screener across NSE stocks and the top 100 crypto coins." };
export const revalidate = 60;

export default async function MarketPage() {
    const [stock, crypto] = await Promise.all([getMarketList("stock"), getMarketList("crypto")]);
    return <MarketDesk mode="screener" initialStock={stock} initialCrypto={crypto} />;
}
