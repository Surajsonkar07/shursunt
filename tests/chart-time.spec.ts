import { test, expect } from "@playwright/test";
import { chartTimeFormatter, chartTickMarkFormatter, formatLocalClock } from "../src/components/terminal/chartTime";
import type { UTCTimestamp } from "lightweight-charts";

test.describe("chart local-time labels", () => {
    // 2026-12-09 18:30 UTC == 2026-12-10 00:00 IST (midnight in India)
    const midnightIst = Math.floor(Date.UTC(2026, 11, 9, 18, 30, 0) / 1000) as UTCTimestamp;

    test("IST labels show the local clock, not UTC", () => {
        const ist = chartTimeFormatter("Asia/Kolkata");
        expect(ist(midnightIst)).toContain("10 Dec");
        expect(ist(midnightIst)).toContain("00:00");
        const utc = chartTimeFormatter("UTC");
        expect(utc(midnightIst)).toContain("09 Dec");
        expect(utc(midnightIst)).toContain("18:30");
    });

    test("a 4h forecast starting at midnight IST ends at 4:00 AM IST", () => {
        const start = midnightIst;
        const end = (start + 4 * 3600) as UTCTimestamp; // start of the would-be 17th candle
        expect(formatLocalClock(start, "Asia/Kolkata")).toMatch(/12:00\s*AM/i);
        expect(formatLocalClock(end, "Asia/Kolkata")).toMatch(/4:00\s*AM/i);
        // And in UTC the same window is 18:30 → 22:30 the previous evening.
        expect(formatLocalClock(start, "UTC")).toMatch(/6:30\s*PM/i);
    });

    test("axis tick formatter uses local time per tick type", () => {
        const fmt = chartTickMarkFormatter("Asia/Kolkata");
        // TickMarkType: Year=0 Month=1 DayOfMonth=2 Time=3 TimeWithSeconds=4
        expect(fmt(midnightIst, 3, "en-GB")).toBe("00:00");
        expect(fmt(midnightIst, 4, "en-GB")).toBe("00:00:00");
        expect(fmt(midnightIst, 2, "en-GB")).toContain("10");
        expect(fmt(midnightIst, 1, "en-GB")).toContain("Dec");
        expect(fmt(midnightIst, 0, "en-GB")).toBe("2026");
        const utc = chartTickMarkFormatter("UTC");
        expect(utc(midnightIst, 3, "en-GB")).toBe("18:30");
    });

    test("15m boundaries stay aligned to IST quarter hours", () => {
        const ist = chartTimeFormatter("Asia/Kolkata");
        for (let k = 0; k < 16; k++) {
            const label = ist((midnightIst + k * 900) as UTCTimestamp);
            expect(label).toMatch(/:(00|15|30|45)$/);
        }
    });
});
