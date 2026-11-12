import { NextResponse } from "next/server";
import { executeOpenRouterCascade, OPENROUTER_FREE_MODELS } from "@/lib/openrouterClient";
import { getMarketList } from "@/lib/market/quotes";
import { getIpoBoard } from "@/lib/market/ipo";
import type { Quote } from "@/lib/market/types";
import { checkRateLimit, clientKey } from "@/lib/requestLimit";

export const maxDuration = 60;

export interface TopPickItem {
    id: string;
    name: string;
    symbol: string;
    assetType: "STOCK" | "CRYPTO" | "IPO";
    currentPrice: string;
    expectedGain: string;
    timeHorizon: string;
    riskRating: string;
    rationale: string;
    catalysts: string[];
    risks: string[];
    keyMetrics: { label: string; value: string }[];
    badge?: string;
}

export interface AdvisorResponse {
    status: "success";
    /** ai = written by a language model from live data; quant = rule-based screen (no key / models unavailable) */
    mode: "ai" | "quant";
    timestamp: string;
    activeModel: string;
    modelIndex: number;
    modelsPoolCount: number;
    investmentSummary: string;
    note?: string;
    picks: TopPickItem[];
}

let cached: { data: AdvisorResponse; at: number } | null = null;
const TTL = 15 * 60 * 1000;

const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 1 ? 6 : 2 })}`;
const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;

function rangePos(q: Quote) {
    return q.high_24h > q.low_24h ? (q.current_price - q.low_24h) / (q.high_24h - q.low_24h) : 0.5;
}

function weekReturn(q: Quote) {
    const s = q.sparkline;
    return s && s.length > 2 ? ((s[s.length - 1] - s[0]) / s[0]) * 100 : null;
}

/** Rule-based screen from live data. Every number in the text is a measured value. */
function quantScreen(stocks: Quote[], coins: Quote[], ipos: Awaited<ReturnType<typeof getIpoBoard>>): TopPickItem[] {
    const picks: TopPickItem[] = [];
    const liveStocks = stocks.filter((s) => s.live && s.current_price > 0);
    const stockRank = [...liveStocks]
        .map((s) => ({ s, score: s.price_change_percentage_24h + rangePos(s) * 1.5 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
    for (const { s } of stockRank) {
        const pos = rangePos(s);
        picks.push({
            id: `stock-${s.symbol}`,
            name: s.name,
            symbol: s.symbol,
            assetType: "STOCK",
            currentPrice: inr(s.current_price),
            expectedGain: `${pct(s.price_change_percentage_24h)} today`,
            timeHorizon: "1-4 WEEKS",
            riskRating: "MODERATE",
            rationale: `Among the strongest NIFTY 50 names today: ${pct(s.price_change_percentage_24h)} and trading in the top ${Math.round((1 - pos) * 100)}% of its day range.`,
            catalysts: [`Day move ${pct(s.price_change_percentage_24h)}`, `Closing near the day high (${Math.round(pos * 100)}% of range)`, "Large-cap liquidity"],
            risks: ["One-day momentum often mean-reverts", "Check the daily chart and run a signal before acting"],
            keyMetrics: [
                { label: "Price", value: inr(s.current_price) },
                { label: "Day range", value: `${inr(s.low_24h)} – ${inr(s.high_24h)}` },
                { label: "Mkt cap", value: s.market_cap ? `₹${Math.round(s.market_cap / 1e7).toLocaleString("en-IN")} Cr` : "—" },
            ],
            badge: "Momentum screen",
        });
    }
    const coinRank = coins
        .slice(0, 30)
        .map((c) => ({ c, w: weekReturn(c) }))
        .filter((x) => x.w != null)
        .sort((a, b) => (b.w as number) + b.c.price_change_percentage_24h - ((a.w as number) + a.c.price_change_percentage_24h))
        .slice(0, 3);
    for (const { c, w } of coinRank) {
        picks.push({
            id: `crypto-${c.symbol}`,
            name: c.name,
            symbol: c.symbol,
            assetType: "CRYPTO",
            currentPrice: usd(c.current_price),
            expectedGain: `${pct(w as number)} over 7d`,
            timeHorizon: "1-4 WEEKS",
            riskRating: "HIGH GROWTH",
            rationale: `Best 7-day trend among the top 30 coins: ${pct(w as number)} over the week and ${pct(c.price_change_percentage_24h)} in the last 24 hours.`,
            catalysts: [`7-day return ${pct(w as number)}`, `24h ${pct(c.price_change_percentage_24h)}`, `Rank #${c.market_cap_rank ?? "—"} by market cap`],
            risks: ["Crypto trends reverse sharply", "Weekly leaders are often extended"],
            keyMetrics: [
                { label: "Price", value: usd(c.current_price) },
                { label: "Rank", value: `#${c.market_cap_rank ?? "—"}` },
                { label: "24h volume", value: c.volume ? `$${(c.volume / 1e6).toFixed(0)}M` : "—" },
            ],
            badge: "Trend screen",
        });
    }
    const ipoRank = [...ipos.open].filter((i) => i.subscriptionTotal != null).sort((a, b) => (b.subscriptionTotal ?? 0) - (a.subscriptionTotal ?? 0)).slice(0, 3);
    for (const i of ipoRank) {
        picks.push({
            id: `ipo-${i.name}`,
            name: i.name,
            symbol: i.symbol || "IPO",
            assetType: "IPO",
            currentPrice: i.priceMax ? `₹${i.priceMax}` : "—",
            expectedGain: `${(i.subscriptionTotal ?? 0).toFixed(2)}× subscribed`,
            timeHorizon: "LISTING DAY",
            riskRating: i.sme ? "ASYMMETRIC ALPHA" : "HIGH GROWTH",
            rationale: `Most subscribed ${i.sme ? "SME" : "mainboard"} issue open now at ${(i.subscriptionTotal ?? 0).toFixed(2)}× demand.`,
            catalysts: [`Subscription ${(i.subscriptionTotal ?? 0).toFixed(2)}×`, i.lotSize ? `Lot of ${i.lotSize} shares` : "Lot size TBA", i.sme ? "SME segment" : "Mainboard"],
            risks: ["High subscription lowers allotment odds", i.sme ? "SME listings are illiquid" : "Listing gains are not guaranteed"],
            keyMetrics: [
                { label: "Band", value: i.priceMax ? `₹${i.priceMin ?? i.priceMax}–${i.priceMax}` : "—" },
                { label: "Subscribed", value: `${(i.subscriptionTotal ?? 0).toFixed(2)}×` },
                { label: "Closes", value: i.closeDate ? new Date(i.closeDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "TBA" },
            ],
            badge: "Demand screen",
        });
    }
    return picks;
}

/** Free models sometimes emit slightly broken JSON. Parse strictly, else salvage each complete pick object. */
function parseModelJson(raw: string): { investmentSummary?: string; picks?: Record<string, unknown>[] } | null {
    try {
        return JSON.parse(raw);
    } catch {
        /* salvage below */
    }
    const summary = raw.match(/"investmentSummary"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1];
    const start = raw.indexOf("[", raw.indexOf('"picks"'));
    const picks: Record<string, unknown>[] = [];
    if (start >= 0) {
        let depth = 0;
        let objStart = -1;
        let inStr = false;
        for (let i = start + 1; i < raw.length; i++) {
            const ch = raw[i];
            if (inStr) {
                if (ch === "\\") i++;
                else if (ch === '"') inStr = false;
                continue;
            }
            if (ch === '"') inStr = true;
            else if (ch === "{") {
                if (depth === 0) objStart = i;
                depth++;
            } else if (ch === "}") {
                depth--;
                if (depth === 0 && objStart >= 0) {
                    try {
                        picks.push(JSON.parse(raw.slice(objStart, i + 1)));
                    } catch {
                        /* skip a broken pick */
                    }
                    objStart = -1;
                }
            } else if (ch === "]" && depth === 0) break;
        }
    }
    if (!picks.length) return null;
    let investmentSummary: string | undefined;
    try {
        investmentSummary = summary ? JSON.parse(`"${summary}"`) : undefined;
    } catch {
        investmentSummary = summary;
    }
    return { investmentSummary, picks };
}

export async function GET(req: Request) {
    const force = new URL(req.url).searchParams.get("refresh") === "true";
    if (force && !checkRateLimit(`picks:${clientKey(req)}`, 3, 5 * 60_000).allowed) {
        return NextResponse.json({ error: "Refresh limit reached — try again in a few minutes." }, { status: 429 });
    }
    if (!force && cached && Date.now() - cached.at < TTL) return NextResponse.json(cached.data);

    const [stockList, cryptoList, ipos] = await Promise.all([getMarketList("stock"), getMarketList("crypto"), getIpoBoard()]);
    const stocks = stockList.items;
    const coins = cryptoList.items;

    let data: AdvisorResponse | null = null;
    let note: string | undefined;

    if (!process.env.OPENROUTER_API_KEY) {
        note = "OPENROUTER_API_KEY is not set, so this is the rule-based screen. Add the key to get language-model research on the same live data.";
    } else {
        try {
            const ctx = {
                stocks: stocks.filter((s) => s.live).slice(0, 20).map((s) => `${s.symbol} ${inr(s.current_price)} (${pct(s.price_change_percentage_24h)})`).join(", "),
                crypto: coins.slice(0, 15).map((c) => `${c.symbol} ${usd(c.current_price)} (24h ${pct(c.price_change_percentage_24h)}, 7d ${weekReturn(c) != null ? pct(weekReturn(c)!) : "n/a"})`).join(", "),
                ipos: [...ipos.open, ...ipos.upcoming].slice(0, 8).map((i) => `${i.name} [${i.status}${i.sme ? ", SME" : ""}] band ${i.priceMax ? `₹${i.priceMin ?? ""}-${i.priceMax}` : "TBA"}, subscribed ${i.subscriptionTotal ?? "n/a"}x`).join("; "),
            };
            const system = `You are a market research analyst for ShursunT, an analysis-only terminal. Using ONLY the live data provided, shortlist 10 instruments worth researching now: 4 NSE stocks, 3 crypto assets, 3 IPOs (fewer if not enough IPOs). Do not invent prices, GMP or financials not in the data. Each pick needs an honest rationale AND risks. Be concise: rationale max 30 words, 2 catalysts and 2 risks of max 8 words each, 2 keyMetrics.
Return strictly valid JSON, no markdown:
{"investmentSummary":"2-3 sentences on today's tone","picks":[{"name":"","symbol":"","assetType":"STOCK|CRYPTO|IPO","currentPrice":"","expectedGain":"short, e.g. '+6% if trend holds'","timeHorizon":"1-4 WEEKS|1-3 MONTHS|6-12 MONTHS|LISTING DAY","riskRating":"CONSERVATIVE|MODERATE|HIGH GROWTH|ASYMMETRIC ALPHA","rationale":"max 30 words","catalysts":["",""],"risks":["",""],"keyMetrics":[{"label":"","value":""}],"badge":""}]}`;
            const user = `Live data (${new Date().toISOString()}):\nNSE: ${ctx.stocks || "unavailable"}\nCrypto: ${ctx.crypto || "unavailable"}\nIPOs (${ipos.source}): ${ctx.ipos || "none open"}`;
            const result = await Promise.race([
                executeOpenRouterCascade([
                    { role: "system", content: system },
                    { role: "user", content: user },
                ]),
                new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Models did not answer within 55 s")), 55_000)),
            ]);
            const raw = result.content.replace(/^```json\s*/i, "").replace(/\s*```$/i, "").trim();
            const parsed = parseModelJson(raw);
            if (parsed?.picks?.length) {
                const arr = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 4) : []);
                data = {
                    status: "success",
                    mode: "ai",
                    timestamp: new Date().toISOString(),
                    activeModel: result.modelUsed,
                    modelIndex: result.modelIndex,
                    modelsPoolCount: OPENROUTER_FREE_MODELS.length,
                    investmentSummary: String(parsed.investmentSummary ?? ""),
                    picks: parsed.picks.slice(0, 10).map((p, idx) => ({
                        id: `pick-${idx + 1}`,
                        name: String(p.name ?? p.symbol ?? `Pick ${idx + 1}`),
                        symbol: String(p.symbol ?? ""),
                        assetType: (["STOCK", "CRYPTO", "IPO"].includes(String(p.assetType)) ? p.assetType : "STOCK") as TopPickItem["assetType"],
                        currentPrice: String(p.currentPrice ?? "—"),
                        expectedGain: String(p.expectedGain ?? "—"),
                        timeHorizon: String(p.timeHorizon ?? "1-3 MONTHS"),
                        riskRating: String(p.riskRating ?? "MODERATE"),
                        rationale: String(p.rationale ?? ""),
                        catalysts: arr(p.catalysts),
                        risks: arr(p.risks),
                        keyMetrics: Array.isArray(p.keyMetrics) ? (p.keyMetrics as { label: string; value: string }[]).slice(0, 3).map((m) => ({ label: String(m.label), value: String(m.value) })) : [],
                        badge: p.badge ? String(p.badge) : undefined,
                    })),
                };
            } else {
                note = "The language model returned an unusable answer, so this is the rule-based screen.";
            }
        } catch (e) {
            note = `AI models unavailable (${(e as Error).message}). Showing the rule-based screen.`;
        }
    }

    if (!data) {
        const picks = quantScreen(stocks, coins, ipos);
        data = {
            status: "success",
            mode: "quant",
            timestamp: new Date().toISOString(),
            activeModel: "Rule-based screen",
            modelIndex: -1,
            modelsPoolCount: OPENROUTER_FREE_MODELS.length,
            investmentSummary: picks.length
                ? "Momentum leaders from NIFTY 50, the strongest 7-day trends among the top 30 coins, and the most subscribed open IPOs — ranked purely from live numbers."
                : "Live market feeds are unavailable, so there is nothing to screen right now.",
            note,
            picks,
        };
    } else if (note) {
        data.note = note;
    }

    cached = { data, at: Date.now() };
    return NextResponse.json(data);
}
