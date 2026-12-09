import "server-only";
import { getCandles, dropFormingCandle } from "./candles";
import { analyse, type ExpertAnalysis } from "@/lib/ta/expert";
import type { AssetType } from "./types";

export const EXPERT_TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h", "1d", "1w"] as const;
export type ExpertTimeframe = (typeof EXPERT_TIMEFRAMES)[number];

/** Which bigger timeframes a trader checks before acting on each chart. */
const HIGHER: Record<ExpertTimeframe, string[]> = {
    "5m": ["15m", "1h"],
    "15m": ["1h", "4h"],
    "30m": ["1h", "4h"],
    "1h": ["4h", "1d"],
    "4h": ["1d", "1w"],
    "1d": ["1w"],
    "1w": [],
};

const CRYPTO_LEADERS = [
    { symbol: "BTC", name: "Bitcoin" },
    { symbol: "ETH", name: "Ethereum" },
];
const STOCK_LEADERS = [
    { symbol: "^NSEI", name: "NIFTY 50" },
    { symbol: "^NSEBANK", name: "NIFTY BANK" },
];

export interface ExpertResponse {
    analysis: ExpertAnalysis | null;
    source: string;
    error?: string;
    generatedAt: string;
}

const cache = new Map<string, { at: number; data: ExpertResponse }>();
const TTL_FAST = 15_000;
const TTL_STD = 35_000;

export async function runExpertDesk(symbolRaw: string, type: AssetType, timeframe: ExpertTimeframe, fresh = false): Promise<ExpertResponse> {
    const symbol = symbolRaw.toUpperCase().replace(/USDT$/, "");
    const key = `${type}:${symbol}:${timeframe}`;
    const ttl = timeframe === "5m" || timeframe === "15m" || timeframe === "30m" ? TTL_FAST : TTL_STD;
    const hit = !fresh ? cache.get(key) : undefined;
    if (hit && Date.now() - hit.at < ttl) return hit.data;

    const leaderDefs = (type === "crypto" ? CRYPTO_LEADERS : STOCK_LEADERS).filter((l) => l.symbol !== symbol);
    const [primary, higher, leaders] = await Promise.all([
        getCandles(symbol, type, timeframe),
        Promise.all(HIGHER[timeframe].map(async (tf) => ({ timeframe: tf, set: await getCandles(symbol, type, tf) }))),
        Promise.all(leaderDefs.map(async (l) => ({ ...l, set: await getCandles(l.symbol, type, timeframe) }))),
    ]);

    const generatedAt = new Date().toISOString();
    if (primary.candles.length < 60) {
        return {
            analysis: null,
            source: primary.source,
            generatedAt,
            error:
                primary.candles.length === 0
                    ? `No ${timeframe} price history for ${symbol}. ${primary.error ?? ""}`.trim()
                    : `Only ${primary.candles.length} ${timeframe} candles for ${symbol} — at least 60 are needed. Try a shorter timeframe.`,
        };
    }

    // Concepts/backtests must run on closed bars only — a forming bar makes every check flicker.
    const closed = (bars: typeof primary.candles, tf: string) => dropFormingCandle(bars, tf, type);
    const analysis = analyse({
        symbol,
        type,
        timeframe,
        bars: closed(primary.candles, timeframe),
        higher: higher.map((h) => ({ timeframe: h.timeframe, bars: closed(h.set.candles, h.timeframe) })),
        leaders: leaders.map((l) => ({ symbol: l.symbol, name: l.name, bars: closed(l.set.candles, timeframe) })),
        selfIsLeader: type === "crypto" ? symbol === "BTC" : symbol.startsWith("^"),
    });
    const data: ExpertResponse = { analysis, source: primary.source, generatedAt };
    cache.set(key, { at: Date.now(), data });
    if (cache.size > 300) for (const [k, v] of cache) if (Date.now() - v.at > TTL_STD) cache.delete(k);
    return data;
}
