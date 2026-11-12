export type AssetType = "stock" | "crypto";

export interface Quote {
    id: string;
    symbol: string;
    name: string;
    image: string | null;
    current_price: number;
    price_change_percentage_24h: number;
    change_abs?: number;
    high_24h: number;
    low_24h: number;
    market_cap?: number;
    market_cap_rank?: number;
    volume?: number;
    sparkline?: number[];
    asset_type: AssetType;
    /** true when the row came from a live source in this request, not the DB cache */
    live?: boolean;
    updated_at?: string;
}

export interface MarketList {
    type: AssetType;
    items: Quote[];
    /** live = straight from Yahoo/CoinGecko, cache = Supabase rows, none = nothing available */
    source: "live" | "cache" | "live+cache" | "none";
    liveSource: string;
    liveCount: number;
    updatedAt: string;
    notes: string[];
}

export interface Candle {
    time: number; // unix seconds
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

export interface CandleSet {
    symbol: string;
    type: AssetType;
    interval: string;
    source: string;
    candles: Candle[];
    error?: string;
}

export interface IndexQuote {
    symbol: string;
    name: string;
    value: number;
    change: number;
    changePercent: number;
    high?: number;
    low?: number;
    sample?: boolean;
}

export interface IntegrationStatus {
    supabase: { configured: boolean; reachable: boolean | null };
    serviceRole: boolean;
    openrouter: boolean;
    indianApi: boolean;
    mailjet: boolean;
    cronSecret: boolean;
    pythonEngine: { url: string; online: boolean; detail?: string };
    marketFeeds: { yahoo: boolean | null; coingecko: boolean | null; binance: boolean | null };
    checkedAt: string;
}
