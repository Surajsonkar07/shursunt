import { NextResponse } from "next/server";
import { searchFunds } from "@/lib/market/funds";

export async function GET(req: Request) {
    const q = (new URL(req.url).searchParams.get("q") || "").trim();
    if (q.length < 3) return NextResponse.json({ items: [], error: "Type at least 3 characters" }, { status: 400 });
    try {
        const items = await searchFunds(q.slice(0, 80));
        return NextResponse.json({ items }, { headers: { "Cache-Control": "public, s-maxage=3600" } });
    } catch (e) {
        return NextResponse.json({ items: [], error: (e as Error).message }, { status: 502 });
    }
}
