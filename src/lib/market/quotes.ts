import "server-only";
import YahooFinance from "yahoo-finance2";
import { unstable_cache } from "next/cache";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import type { AssetType, MarketList, Quote } from "./types";

const yahoo = new YahooFinance();

/** NIFTY 50 constituents — the live layer for Indian equities (no API key needed). */
export const NIFTY_50 = [
    "RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK", "BHARTIARTL", "SBIN", "LICI", "ITC", "HINDUNILVR",
    "LT", "BAJFINANCE", "SUNPHARMA", "MARUTI", "TATAMOTORS", "NTPC", "ONGC", "ADANIENT", "TITAN", "AXISBANK",
    "KOTAKBANK", "HCLTECH", "ASIANPAINT", "ULTRACEMCO", "WIPRO", "NESTLEIND", "POWERGRID", "M&M", "BAJAJFINSV", "JSWSTEEL",
    "TATASTEEL", "COALINDIA", "ADANIPORTS", "GRASIM", "TECHM", "HINDALCO", "INDUSINDBK", "DRREDDY", "CIPLA", "BRITANNIA",
    "EICHERMOT", "APOLLOHOSP", "HEROMOTOCO", "BPCL", "SBILIFE", "HDFCLIFE", "DIVISLAB", "TATACONSUM", "BAJAJ-AUTO", "SHRIRAMFIN",
];

const COINGECKO = "https://api.coingecko.com/api/v3";

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    let t: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, rej) => {
        t = setTimeout(() => rej(new Error(`timeout after ${ms}ms`)), ms);
    });
    try {
        return await Promise.race([p, timeout]);
    } finally {
        if (t) clearTimeout(t);
    }
}

// ---------------------------------------------------------------------------
// Live sources
// ---------------------------------------------------------------------------

async function liveStocks(): Promise<Quote[]> {
    const symbols = NIFTY_50.map((s) => `${s}.NS`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[] = await withTimeout(yahoo.quote(symbols) as Promise<any[]>, 9000);
    if (!Array.isArray(rows)) return [];
    return rows
        .filter((q) => q && q.regularMarketPrice != null)
        .map((q, i) => {
            const sym = String(q.symbol).replace(/\.NS$/, "");
            return {
                id: sym,
                symbol: sym,
                name: q.longName || q.shortName || sym,
                image: null,
                current_price: Number(q.regularMarketPrice),
                price_change_percentage_24h: Number(q.regularMarketChangePercent ?? 0),
                change_abs: Number(q.regularMarketChange ?? 0),
                high_24h: Number(q.regularMarketDayHigh ?? q.regularMarketPrice),
                low_24h: Number(q.regularMarketDayLow ?? q.regularMarketPrice),
                market_cap: Number(q.marketCap ?? 0),
                market_cap_rank: i + 1,
                volume: Number(q.regularMarketVolume ?? 0),
                asset_type: "stock" as const,
            };
        })
        .sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0))
        .map((q, i) => ({ ...q, market_cap_rank: i + 1 }));
}

async function liveCrypto(): Promise<Quote[]> {
    const res = await withTimeout(
        fetch(
            `${COINGECKO}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h`,
            { headers: { Accept: "application/json" }, next: { revalidate: 60 } },
        ),
        8000,
    );
    if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list: any[] = await res.json();
    return list.map((c, i) => {
        const prices: number[] = c.sparkline_in_7d?.price ?? [];
        // Down-sample the 7d sparkline (168 points) to 42 points to keep payload small.
        const spark = prices.filter((_, idx) => idx % 4 === 0);
        return {
            id: c.id,
            symbol: String(c.symbol).toUpperCase(),
            name: c.name,
            image: c.image ?? null,
            current_price: Number(c.current_price ?? 0),
            price_change_percentage_24h: Number(c.price_change_percentage_24h ?? 0),
            change_abs: Number(c.price_change_24h ?? 0),
            high_24h: Number(c.high_24h ?? c.current_price ?? 0),
            low_24h: Number(c.low_24h ?? c.current_price ?? 0),
            market_cap: Number(c.market_cap ?? 0),
            market_cap_rank: Number(c.market_cap_rank ?? i + 1),
            volume: Number(c.total_volume ?? 0),
            sparkline: spark,
            asset_type: "crypto" as const,
        };
    });
}

// ---------------------------------------------------------------------------
// Supabase cache (wider universe that /api/sync and scripts keep filled)
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normaliseDbRow(item: any, type: AssetType, index: number): Quote {
    const isStock = type === "stock";
    const symbol = String(item.symbol ?? "").toUpperCase();
    return {
        id: String(item.id ?? symbol),
        symbol: isStock ? symbol : symbol.replace(/USDT$/, ""),
        name: item.name ?? symbol,
        image: item.image ?? null,
        current_price: Number(isStock ? item.current_price : item.price_usd ?? item.current_price) || 0,
        price_change_percentage_24h: Number(isStock ? item.price_change_percentage_24h : item.change_24h ?? item.price_change_percentage_24h) || 0,
        high_24h: Number(item.high_24h) || 0,
        low_24h: Number(item.low_24h) || 0,
        market_cap: Number(isStock ? item.market_cap : item.market_cap_usd ?? item.market_cap) || 0,
        market_cap_rank: Number(item.market_cap_rank ?? item.rank ?? index + 1),
        volume: Number(item.volume ?? item.volume_24h) || 0,
        asset_type: type,
        updated_at: item.updated_at ?? undefined,
    };
}

async function dbList(type: AssetType): Promise<Quote[]> {
    if (!isSupabaseConfigured) return [];
    const table = type === "stock" ? "indian_stocks" : "crypto_coins";
    const { data, error } = await withTimeout(
        supabase
            .from(table)
            .select("*")
            .order(type === "stock" ? "market_cap" : "rank", { ascending: type === "crypto", nullsFirst: false })
            .limit(1000) as Promise<{ data: unknown[] | null; error: { message: string } | null }>,
        6000,
    );
    if (error) throw new Error(error.message);
    return (data ?? []).map((row, i) => normaliseDbRow(row, type, i));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

async function buildList(type: AssetType): Promise<MarketList> {
    const [live, db] = await Promise.allSettled([type === "stock" ? liveStocks() : liveCrypto(), dbList(type)]);
    const liveRows = live.status === "fulfilled" ? live.value : [];
    const dbRows = db.status === "fulfilled" ? db.value : [];
    const notes: string[] = [];
    if (live.status === "rejected") notes.push(`${type === "stock" ? "Yahoo Finance" : "CoinGecko"} unavailable: ${String(live.reason?.message ?? live.reason)}`);
    if (db.status === "rejected") {
        const msg = String(db.reason?.message ?? db.reason);
        notes.push(/fetch failed|ENOTFOUND|timeout/i.test(msg) ? "Supabase is unreachable, so only the live core list is shown." : `Supabase cache error: ${msg}`);
    }
    if (!isSupabaseConfigured) notes.push("Supabase not configured — showing the live core list only.");

    // Live rows win; the database adds the wider universe behind them.
    const bySymbol = new Map<string, Quote>();
    for (const row of dbRows) if (row.symbol) bySymbol.set(row.symbol, row);
    for (const row of liveRows) bySymbol.set(row.symbol, { ...bySymbol.get(row.symbol), ...row, live: true });
    const items = [...bySymbol.values()].sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0));

    const source =
        liveRows.length && dbRows.length ? "live+cache" : liveRows.length ? "live" : dbRows.length ? "cache" : "none";

    return {
        type,
        items,
        source,
        liveSource: type === "stock" ? "Yahoo Finance (NSE)" : "CoinGecko",
        liveCount: liveRows.length,
        updatedAt: new Date().toISOString(),
        notes,
    };
}

const cachedList = unstable_cache(buildList, ["market-list-v3"], { revalidate: 60, tags: ["market-list"] });

export async function getMarketList(type: AssetType): Promise<MarketList> {
    try {
        return await cachedList(type);
    } catch (e) {
        return {
            type,
            items: [],
            source: "none",
            liveSource: type === "stock" ? "Yahoo Finance (NSE)" : "CoinGecko",
            liveCount: 0,
            updatedAt: new Date().toISOString(),
            notes: [`Market data failed: ${(e as Error).message}`],
        };
    }
}

/** Single-asset quote, used by the asset detail page. */
export async function getQuote(symbol: string, type: AssetType): Promise<Quote | null> {
    const list = await getMarketList(type);
    const s = symbol.toUpperCase().replace(/USDT$/, "");
    const hit = list.items.find((q) => q.symbol === s || q.id.toLowerCase() === symbol.toLowerCase());
    if (hit) return hit;
    if (type === "stock") {
        try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const q: any = await withTimeout(yahoo.quote(`${s}.NS`) as Promise<any>, 6000);
            if (q?.regularMarketPrice != null) {
                return {
                    id: s,
                    symbol: s,
                    name: q.longName || q.shortName || s,
                    image: null,
                    current_price: q.regularMarketPrice,
                    price_change_percentage_24h: q.regularMarketChangePercent ?? 0,
                    change_abs: q.regularMarketChange ?? 0,
                    high_24h: q.regularMarketDayHigh ?? q.regularMarketPrice,
                    low_24h: q.regularMarketDayLow ?? q.regularMarketPrice,
                    market_cap: q.marketCap ?? 0,
                    volume: q.regularMarketVolume ?? 0,
                    asset_type: "stock",
                    live: true,
                };
            }
        } catch {
            /* fall through */
        }
    }
    return null;
}
