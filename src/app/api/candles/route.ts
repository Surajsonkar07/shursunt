import { NextResponse } from "next/server";
import { getCandles, CANDLE_INTERVALS } from "@/lib/market/candles";

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "").trim();
    const type = searchParams.get("type") === "stock" ? "stock" : "crypto";
    const interval = searchParams.get("interval") || "1d";

    if (!symbol || !/^[\^A-Za-z0-9&._-]{1,24}$/.test(symbol)) {
        return NextResponse.json({ error: "A valid symbol is required" }, { status: 400 });
    }
    if (!CANDLE_INTERVALS.includes(interval)) {
        return NextResponse.json({ error: `interval must be one of ${CANDLE_INTERVALS.join(", ")}` }, { status: 400 });
    }

    const fresh = searchParams.get("fresh") === "1";
    const isIntraday = interval === "5m" || interval === "15m" || interval === "30m";
    const data = await getCandles(symbol, type, interval);
    return NextResponse.json(data, {
        status: data.candles.length ? 200 : 502,
        headers: {
            "Cache-Control": fresh ? "no-store" : isIntraday ? "public, s-maxage=15, stale-while-revalidate=30" : "public, s-maxage=30, stale-while-revalidate=120",
        },
    });
}
