import type { UTCTimestamp } from "lightweight-charts";

/**
 * Chart axis times in the viewer's local timezone.
 *
 * lightweight-charts formats axis times in UTC by default, so a candle starting at
 * 00:00 IST was labelled 18:30 — confusing and wrong-looking for users. The candles
 * themselves are UTC-anchored exchange bars (correct); only the labels change.
 * Formatters are cached per timezone.
 */
const cache = new Map<string, Intl.DateTimeFormat>();

export function chartDateTimeFormat(timeZone?: string): Intl.DateTimeFormat {
    const tz = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    let fmt = cache.get(tz);
    if (!fmt) {
        // Pinned en-GB: deterministic "10 Dec 00:00" ordering and 00–23 hours on every
        // system locale (en-US would print "Dec 10, 24:00" for midnight).
        fmt = new Intl.DateTimeFormat("en-GB", {
            timeZone: tz,
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        });
        cache.set(tz, fmt);
    }
    return fmt;
}

/** lightweight-charts `localization.timeFormatter`: timestamp → "10 Dec 00:30" (local). */
export function chartTimeFormatter(timeZone?: string): (time: UTCTimestamp) => string {
    const fmt = chartDateTimeFormat(timeZone);
    return (time) => fmt.format(new Date(Number(time) * 1000));
}

// TickMarkType values from lightweight-charts (kept numeric so this module stays
// importable without the chart runtime): Year=0, Month=1, DayOfMonth=2, Time=3, TimeWithSeconds=4.
const tickCache = new Map<string, Intl.DateTimeFormat>();
function tickFormat(tz: string, kind: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    const key = `${tz}:${kind}`;
    let fmt = tickCache.get(key);
    if (!fmt) {
        fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...opts });
        tickCache.set(key, fmt);
    }
    return fmt;
}

/**
 * lightweight-charts `timeScale.tickMarkFormatter` — the AXIS TICK labels (the
 * `localization.timeFormatter` above only drives the crosshair label in v5).
 * Returns short local-time strings per tick type ("2026", "Dec", "10 Dec", "00:30").
 */
export function chartTickMarkFormatter(timeZone?: string): (time: UTCTimestamp, tickMarkType: number, locale: string) => string | null {
    const tz = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return (time, tickMarkType) => {
        if (typeof time !== "number") return null; // BusinessDay points: keep library default
        const d = new Date(time * 1000);
        switch (tickMarkType) {
            case 0:
                return tickFormat(tz, "year", { year: "numeric" }).format(d);
            case 1:
                return tickFormat(tz, "month", { month: "short" }).format(d);
            case 2:
                return tickFormat(tz, "day", { day: "2-digit", month: "short" }).format(d);
            case 4:
                return tickFormat(tz, "timesec", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(d);
            case 3:
            default:
                return tickFormat(tz, "time", { hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
        }
    };
}

/** Short local clock time for captions, e.g. "12:00 AM" / "4:00 AM". */
export function formatLocalClock(epochSec: number, timeZone?: string): string {
    return new Intl.DateTimeFormat(undefined, {
        timeZone,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    }).format(new Date(epochSec * 1000));
}
