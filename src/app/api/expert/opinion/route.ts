import { NextResponse } from "next/server";
import { executeOpenRouterCascade } from "@/lib/openrouterClient";
import { EXPERT_TIMEFRAMES, runExpertDesk, type ExpertTimeframe } from "@/lib/market/expertDesk";
import { checkRateLimit, clientKey } from "@/lib/requestLimit";

export const maxDuration = 60;

/**
 * POST { symbol, type, timeframe } — asks a language model to write a second opinion in the voice
 * of an experienced trader. It is given ONLY the numbers the rule engine computed (re-computed here,
 * never taken from the client), and told not to add facts of its own.
 */
export async function POST(req: Request) {
    if (!process.env.OPENROUTER_API_KEY) {
        return NextResponse.json({ error: "OPENROUTER_API_KEY is not set, so the AI second opinion is off. The rule-based notes above are complete on their own." }, { status: 503 });
    }
    if (!checkRateLimit(`opinion:${clientKey(req)}`, 6, 5 * 60_000).allowed) {
        return NextResponse.json({ error: "Second-opinion limit reached — try again in a few minutes." }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));
    const symbol = String(body.symbol || "").trim();
    const type = body.type === "stock" ? "stock" : "crypto";
    const tf = String(body.timeframe || "");
    if (!symbol || !/^[\^A-Za-z0-9&._-]{1,24}$/.test(symbol) || !(EXPERT_TIMEFRAMES as readonly string[]).includes(tf)) {
        return NextResponse.json({ error: "symbol and timeframe are required" }, { status: 400 });
    }

    const { analysis: a, error } = await runExpertDesk(symbol, type, tf as ExpertTimeframe);
    if (!a) return NextResponse.json({ error: error || "No analysis available" }, { status: 502 });

    const facts = {
        instrument: `${a.symbol} (${a.type}), ${a.timeframe} chart`,
        price: a.price,
        ruleEngineVerdict: a.verdict,
        blendedScore: a.score,
        chartScore: a.techScore,
        confidence: a.confidence,
        checks: a.concepts.map((c) => `${c.name}: ${c.reading} [${c.score > 0.25 ? "bullish" : c.score < -0.25 ? "bearish" : "neutral"}]`),
        timeframes: a.timeframes.map((t) => `${t.timeframe}: ${t.label}${t.rsi != null ? `, RSI ${t.rsi.toFixed(0)}` : ""}`),
        leaders: a.leaders.map((l) => `${l.name}: ${l.trendLabel}, correlation ${l.corr?.toFixed(2) ?? "n/a"}, beta ${l.beta?.toFixed(2) ?? "n/a"}, relative strength ${l.relStrengthPct?.toFixed(1) ?? "n/a"}%`),
        plan: a.plan,
        support: a.levels.support,
        resistance: a.levels.resistance,
        vetoesApplied: a.adjustments,
        backtest: a.backtest,
    };

    try {
        const result = await Promise.race([
            executeOpenRouterCascade(
                [
                    {
                        role: "system",
                        content:
                            "You are a discretionary trader with 15 years of experience across Indian equities and crypto, reviewing a junior analyst's worksheet. Using ONLY the facts in the worksheet, write a second opinion in plain English: (1) one sentence verdict — agree or disagree with the rule engine and why; (2) the two strongest pieces of evidence; (3) the biggest risk to the idea; (4) what you would wait for before acting. Maximum 150 words. No headings, no bullet symbols, no disclaimers, no numbers that are not in the worksheet. Never tell the reader to buy or sell with certainty; this is analysis, not advice.",
                    },
                    { role: "user", content: JSON.stringify(facts) },
                ],
                0.3,
            ),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error("The model did not answer within 45 s")), 45_000)),
        ]);
        const text = result.content.replace(/^```[a-z]*\s*/i, "").replace(/\s*```$/, "").trim();
        if (!text) throw new Error("The model returned an empty answer");
        return NextResponse.json({ opinion: text.slice(0, 1600), model: result.modelUsed });
    } catch (e) {
        return NextResponse.json({ error: `AI second opinion unavailable: ${(e as Error).message}. The rule-based notes are unaffected.` }, { status: 504 });
    }
}
