import { NextResponse } from "next/server";
import { getStrictForecastPath } from "@/lib/market/forecastService";
import { FORECAST_STEPS, planForStep } from "@/lib/ml/forecast";
import { checkRateLimit, clientKey } from "@/lib/requestLimit";

export const maxDuration = 30;

const HORIZONS = ["5m", "15m", "30m", "1h", "4h", "1d", "1w"];

/**
 * GET /api/forecast?symbol=BTC&type=crypto&horizon=4h&step=5m&targetPrice=50600&confidence=60
 * Rebuilds ONLY the forecast path at a user-selected candle timeframe (5m–1d).
 * The analysis itself is not re-run; target/confidence come from the displayed result.
 */
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "").trim();
    const type = searchParams.get("type") === "stock" ? "stock" : "crypto";
    const horizon = searchParams.get("horizon") || "4h";
    const step = searchParams.get("step") || "";
    const targetPrice = Number(searchParams.get("targetPrice"));
    const confidence = Number(searchParams.get("confidence") ?? 50);

    if (!symbol || !/^[\^A-Za-z0-9&._-]{1,24}$/.test(symbol)) {
        return NextResponse.json({ success: false, error: "A valid symbol is required" }, { status: 400 });
    }
    if (!HORIZONS.includes(horizon)) {
        return NextResponse.json({ success: false, error: `horizon must be one of ${HORIZONS.join(", ")}` }, { status: 400 });
    }
    if (!(FORECAST_STEPS as readonly string[]).includes(step)) {
        return NextResponse.json({ success: false, error: `step must be one of ${FORECAST_STEPS.join(", ")}` }, { status: 400 });
    }
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
        return NextResponse.json({ success: false, error: "A valid targetPrice is required" }, { status: 400 });
    }
    const plan = planForStep(horizon, step);
    if (!plan) {
        return NextResponse.json(
            { success: false, error: `Step ${step} cannot draw a ${horizon} horizon (step must be ≤ horizon and produce ≤ 96 candles).` },
            { status: 400 },
        );
    }
    if (!checkRateLimit(`forecast:${clientKey(req)}`, 60, 60_000).allowed) {
        return NextResponse.json({ success: false, error: "Too many forecast requests — wait a minute and try again." }, { status: 429 });
    }

    const { forecast, unavailable } = await getStrictForecastPath({
        symbol: symbol.toUpperCase().replace(/USDT$/, ""),
        type,
        horizon,
        step,
        targetPrice,
        confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, confidence)) : 50,
    });
    return NextResponse.json(
        { success: true, forecast, unavailable: forecast ? undefined : unavailable },
        { headers: { "Cache-Control": "private, max-age=15" } },
    );
}
