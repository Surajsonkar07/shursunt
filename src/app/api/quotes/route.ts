import { NextResponse } from "next/server";
import { getMarketList } from "@/lib/market/quotes";

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") === "crypto" ? "crypto" : "stock";
    const list = await getMarketList(type);
    return NextResponse.json(list, {
        headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" },
    });
}
