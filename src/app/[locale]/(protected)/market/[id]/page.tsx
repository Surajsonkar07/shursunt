import type { Metadata } from "next";
import { AssetView } from "@/components/market/AssetView";
import { getQuote } from "@/lib/market/quotes";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ type?: string }> };

const KNOWN_CRYPTO = new Set(["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX", "DOT", "LINK", "TRX", "TON", "LTC", "SHIB", "MATIC", "NEAR", "UNI"]);

function resolve(id: string, type?: string) {
    const symbol = decodeURIComponent(id).toUpperCase().replace(/USDT$/, "");
    const assetType = type === "crypto" || type === "stock" ? type : KNOWN_CRYPTO.has(symbol) ? "crypto" : "stock";
    return { symbol, assetType } as const;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
    const { symbol } = resolve((await params).id, (await searchParams).type);
    return { title: `${symbol.replace(/^\^/, "")} chart & signal`, description: `Live price, candlestick chart and model signal for ${symbol}.` };
}

export default async function AssetPage({ params, searchParams }: Props) {
    const { symbol, assetType } = resolve((await params).id, (await searchParams).type);
    const quote = symbol.startsWith("^") ? null : await getQuote(symbol, assetType);
    return <AssetView symbol={quote?.symbol ?? symbol} type={assetType} initial={quote} />;
}
