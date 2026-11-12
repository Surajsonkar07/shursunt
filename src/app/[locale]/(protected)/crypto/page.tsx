import type { Metadata } from "next";
import { MarketDesk } from "@/components/market/MarketDesk";
import { getMarketList } from "@/lib/market/quotes";

export const metadata: Metadata = { title: "Crypto", description: "Top 100 coins with heatmap, sparklines and live prices." };
export const revalidate = 60;

export default async function CryptoPage() {
    const crypto = await getMarketList("crypto");
    return <MarketDesk mode="crypto" initialCrypto={crypto} />;
}
