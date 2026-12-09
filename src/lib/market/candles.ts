import "server-only";
import YahooFinance from "yahoo-finance2";
import type { AssetType, Candle, CandleSet } from "./types";

const yahoo = new YahooFinance();

/** UI interval → Binance interval + candle count */
const BINANCE: Record<string, { interval: string; limit: number }> = {
    "1m": { interval: "1m", limit: 600 },
    "5m": { interval: "5m", limit: 400 },
    "15m": { interval: "15m", limit: 400 },
    "30m": { interval: "30m", limit: 400 },
    "1h": { interval: "1h", limit: 400 },
    "4h": { interval: "4h", limit: 400 },
    "8h": { interval: "8h", limit: 400 },
    "12h": { interval: "12h", limit: 400 },
    "1d": { interval: "1d", limit: 365 },
    "1w": { interval: "1w", limit: 260 },
};

/** UI interval → Yahoo interval + look-back days */
const YAHOO: Record<string, { interval: "1m" | "5m" | "15m" | "30m" | "1h" | "1d" | "1wk"; days: number }> = {
    "1m": { interval: "1m", days: 7 },
    "5m": { interval: "5m", days: 7 },
    "15m": { interval: "15m", days: 30 },
    "30m": { interval: "30m", days: 45 },
    "1h": { interval: "1h", days: 90 },
    "4h": { interval: "1h", days: 180 }, // aggregated to 4h below
    "8h": { interval: "1h", days: 180 }, // aggregated to 8h below
    "12h": { interval: "1h", days: 180 }, // aggregated to 12h below
    "1d": { interval: "1d", days: 730 },
    "1w": { interval: "1wk", days: 365 * 5 },
};

export const CANDLE_INTERVALS = Object.keys(BINANCE);

// Pure helpers live in candleUtils (unit-testable without the server-only boundary).
export { INTERVAL_SECONDS, isFormingBar, dropFormingCandle } from "./candleUtils";

function aggregate(candles: Candle[], size: number): Candle[] {
    const out: Candle[] = [];
    for (let i = 0; i < candles.length; i += size) {
        const chunk = candles.slice(i, i + size);
        if (!chunk.length) continue;
        out.push({
            time: chunk[0].time,
            open: chunk[0].open,
            high: Math.max(...chunk.map((c) => c.high)),
            low: Math.min(...chunk.map((c) => c.low)),
            close: chunk[chunk.length - 1].close,
            volume: chunk.reduce((s, c) => s + c.volume, 0),
        });
    }
    return out;
}

async function binanceCandles(base: string, interval: string): Promise<Candle[]> {
    const cfg = BINANCE[interval] ?? BINANCE["4h"];
    const pair = `${base.toUpperCase().replace(/USDT$/, "")}USDT`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    try {
        const res = await fetch(
            `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${cfg.interval}&limit=${cfg.limit}`,
            { signal: ctrl.signal, cache: "no-store" },
        );
        if (!res.ok) throw new Error(`Binance ${res.status}`);
        const rows: unknown[][] = await res.json();
        return rows.map((k) => ({
            time: Math.floor(Number(k[0]) / 1000),
            open: Number(k[1]),
            high: Number(k[2]),
            low: Number(k[3]),
            close: Number(k[4]),
            volume: Number(k[5]),
        }));
    } finally {
        clearTimeout(t);
    }
}

async function yahooCandles(yahooSymbol: string, interval: string): Promise<Candle[]> {
    const cfg = YAHOO[interval] ?? YAHOO["1d"];
    const period1 = new Date(Date.now() - cfg.days * 86400_000);
    const chart = await yahoo.chart(yahooSymbol, { period1, period2: new Date(), interval: cfg.interval });
    const candles: Candle[] = (chart?.quotes ?? [])
        .filter((q) => q.open != null && q.high != null && q.low != null && q.close != null)
        .map((q) => ({
            time: Math.floor(new Date(q.date).getTime() / 1000),
            open: Number(q.open),
            high: Number(q.high),
            low: Number(q.low),
            close: Number(q.close),
            volume: Number(q.volume ?? 0),
        }));
    const agg = interval === "4h" ? 4 : interval === "8h" ? 8 : interval === "12h" ? 12 : 1;
    return agg > 1 ? aggregate(candles, agg) : candles;
}

/** OHLCV candles. Crypto: Binance, then Yahoo `XXX-USD`. Stocks: Yahoo `.NS`, then `.BO`. */
export async function getCandles(symbol: string, type: AssetType, interval = "1d"): Promise<CandleSet> {
    const clean = symbol.toUpperCase().replace(/USDT$/, "");
    const errors: string[] = [];

    if (type === "crypto") {
        try {
            const candles = await binanceCandles(clean, interval);
            if (candles.length) return { symbol: clean, type, interval, source: "Binance", candles };
        } catch (e) {
            errors.push((e as Error).message);
        }
        try {
            const candles = await yahooCandles(`${clean}-USD`, interval);
            if (candles.length) return { symbol: clean, type, interval, source: "Yahoo Finance", candles };
        } catch (e) {
            errors.push((e as Error).message);
        }
    } else {
        const isIndex = clean.startsWith("^");
        for (const s of isIndex ? [clean] : [`${clean}.NS`, `${clean}.BO`]) {
            try {
                const candles = await yahooCandles(s, interval);
                if (candles.length) return { symbol: clean, type, interval, source: `Yahoo Finance (${s})`, candles };
            } catch (e) {
                errors.push(`${s}: ${(e as Error).message}`);
            }
        }
    }
    return { symbol: clean, type, interval, source: "none", candles: [], error: errors.join("; ") || "No data" };
}
