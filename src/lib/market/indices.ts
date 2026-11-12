import "server-only";
import YahooFinance from "yahoo-finance2";
import { unstable_cache } from "next/cache";
import type { IndexQuote } from "./types";

const yahoo = new YahooFinance();

export const INDICES = [
    { symbol: "^NSEI", name: "NIFTY 50" },
    { symbol: "^BSESN", name: "SENSEX" },
    { symbol: "^NSEBANK", name: "NIFTY BANK" },
    { symbol: "^CNXIT", name: "NIFTY IT" },
    { symbol: "^INDIAVIX", name: "INDIA VIX" },
];

/** Shown only when Yahoo cannot be reached; always flagged `sample: true`. */
const SAMPLE: IndexQuote[] = [
    { symbol: "^NSEI", name: "NIFTY 50", value: 25145.3, change: 124.5, changePercent: 0.5, sample: true },
    { symbol: "^BSESN", name: "SENSEX", value: 82365.7, change: 380.2, changePercent: 0.46, sample: true },
    { symbol: "^NSEBANK", name: "NIFTY BANK", value: 54210.4, change: -96.3, changePercent: -0.18, sample: true },
    { symbol: "^CNXIT", name: "NIFTY IT", value: 41820.15, change: 212.6, changePercent: 0.51, sample: true },
    { symbol: "^INDIAVIX", name: "INDIA VIX", value: 13.85, change: -0.45, changePercent: -3.15, sample: true },
];

async function fetchIndices(): Promise<{ items: IndexQuote[]; live: boolean; error?: string }> {
    try {
        type Row = { symbol?: string; regularMarketPrice?: number; regularMarketChange?: number; regularMarketChangePercent?: number; regularMarketDayHigh?: number; regularMarketDayLow?: number };
        const rows = (await Promise.race([
            yahoo.quote(INDICES.map((i) => i.symbol)) as Promise<unknown>,
            new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
        ])) as Row[];
        const items: IndexQuote[] = INDICES.flatMap((idx) => {
            const q = rows.find((r) => r?.symbol === idx.symbol);
            if (!q || q.regularMarketPrice == null) return [];
            return [
                {
                    symbol: idx.symbol,
                    name: idx.name,
                    value: Number(q.regularMarketPrice),
                    change: Number(q.regularMarketChange ?? 0),
                    changePercent: Number(q.regularMarketChangePercent ?? 0),
                    high: q.regularMarketDayHigh ?? undefined,
                    low: q.regularMarketDayLow ?? undefined,
                },
            ];
        });
        if (items.length) return { items, live: true };
        return { items: SAMPLE, live: false, error: "Yahoo returned no index quotes" };
    } catch (e) {
        return { items: SAMPLE, live: false, error: (e as Error).message };
    }
}

export const getIndices = unstable_cache(fetchIndices, ["indices-v2"], { revalidate: 60 });
