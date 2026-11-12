import { NextResponse } from "next/server";
import { AI_ENGINE_URL, enginePredict, pingEngine } from "@/lib/market/engine";
import { checkRateLimit, clientKey } from "@/lib/requestLimit";

export const maxDuration = 60;

/** GET: is the Python engine online? */
export async function GET() {
    const ping = await pingEngine();
    return NextResponse.json({ url: AI_ENGINE_URL, ...ping });
}

/** POST { symbol, timeframe }: run the Python LSTM + XGBoost + OpenCV ensemble for a crypto pair. */
export async function POST(req: Request) {
    const limit = checkRateLimit(`engine:${clientKey(req)}`, 6, 60_000);
    if (!limit.allowed) {
        return NextResponse.json({ error: "Too many engine runs — wait a minute and try again." }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const symbol = String(body.symbol || "BTC").toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "");
    const timeframe = ["15m", "1h", "4h", "1d", "1w"].includes(body.timeframe) ? body.timeframe : "4h";
    if (!symbol) return NextResponse.json({ error: "symbol is required" }, { status: 400 });

    const { result, error } = await enginePredict(`${symbol}/USDT`, timeframe);
    if (!result) {
        return NextResponse.json(
            {
                error,
                offline: true,
                hint: "Start it with: cd ai_engine && pip install -r requirements.txt && python main.py (or set AI_ENGINE_URL).",
            },
            { status: 503 },
        );
    }
    return NextResponse.json({ result });
}
