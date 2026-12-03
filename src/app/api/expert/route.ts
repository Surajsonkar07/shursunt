import { NextResponse } from "next/server";
import { EXPERT_TIMEFRAMES, runExpertDesk, type ExpertTimeframe } from "@/lib/market/expertDesk";
import { checkRateLimit, clientKey } from "@/lib/requestLimit";

export const maxDuration = 30;

/** GET /api/expert?symbol=SOL&type=crypto&timeframe=4h — the trader-desk analysis. */
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "").trim();
    const type = searchParams.get("type") === "stock" ? "stock" : "crypto";
    const tf = searchParams.get("timeframe") || (type === "stock" ? "1d" : "4h");

    const fresh = searchParams.get("fresh") === "1";

    if (!symbol || !/^[\^A-Za-z0-9&._-]{1,24}$/.test(symbol)) return NextResponse.json({ error: "A valid symbol is required" }, { status: 400 });
    if (!(EXPERT_TIMEFRAMES as readonly string[]).includes(tf)) {
        return NextResponse.json({ error: `timeframe must be one of ${EXPERT_TIMEFRAMES.join(", ")}` }, { status: 400 });
    }
    if (!checkRateLimit(`expert:${clientKey(req)}`, 40, 60_000).allowed) {
        return NextResponse.json({ error: "Too many analyses — wait a minute and try again." }, { status: 429 });
    }

    try {
        const data = await runExpertDesk(symbol, type, tf as ExpertTimeframe, fresh);
        return NextResponse.json(data, {
            status: data.analysis ? 200 : 502,
            headers: { "Cache-Control": fresh ? "no-store" : "private, max-age=15" },
        });
    } catch (e) {
        return NextResponse.json({ analysis: null, error: (e as Error).message, source: "none", generatedAt: new Date().toISOString() }, { status: 500 });
    }
}
