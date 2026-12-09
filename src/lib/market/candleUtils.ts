import type { AssetType } from "./types";

/**
 * Pure candle helpers (no server-only imports) so they can be unit-tested directly.
 * Re-exported from ./candles for existing server-side callers.
 */

export const INTERVAL_SECONDS: Record<string, number> = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "4h": 14400,
    "8h": 28800,
    "12h": 43200,
    "1d": 86400,
    "1w": 604800,
};

const istParts = (epochSec: number) => {
    const d = new Date(epochSec * 1000);
    const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).split(":").map(Number);
    return { ymd, minutes: (hm[0] ?? 0) * 60 + (hm[1] ?? 0) };
};

/**
 * True while a bar is still forming. Indicators computed on a forming bar flicker every tick,
 * so analysis should use closed bars only. Daily/weekly NSE bars close at 15:30 IST, not at
 * UTC midnight, hence the session-aware branch for stocks.
 */
export function isFormingBar(barTimeSec: number, interval: string, type: AssetType, nowSec = Math.floor(Date.now() / 1000)): boolean {
    if (type === "stock" && (interval === "1d" || interval === "1w")) {
        const bar = istParts(barTimeSec);
        const now = istParts(nowSec);
        if (interval === "1d") return bar.ymd === now.ymd && now.minutes < 15 * 60 + 30;
        // Weekly Yahoo bars are timestamped Monday; the current week is still open until Friday close.
        const mondayYmd = (() => {
            const [y, m, dd] = now.ymd.split("-").map(Number);
            const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); // 0 Sun … 6 Sat (approx for IST date)
            const offset = dow === 0 ? -6 : 1 - dow;
            const mon = new Date(Date.UTC(y, m - 1, dd + offset));
            return mon.toISOString().slice(0, 10);
        })();
        const inCurrentWeek = bar.ymd >= mondayYmd && bar.ymd <= now.ymd;
        return inCurrentWeek && now.minutes < 15 * 60 + 30;
    }
    const step = INTERVAL_SECONDS[interval];
    return step ? barTimeSec + step > nowSec : false;
}

/** Drop the last candle when it is still forming (see isFormingBar). */
export function dropFormingCandle<T extends { time: number }>(candles: T[], interval: string, type: AssetType): T[] {
    if (candles.length < 2) return candles;
    return isFormingBar(candles[candles.length - 1].time, interval, type) ? candles.slice(0, -1) : candles;
}
