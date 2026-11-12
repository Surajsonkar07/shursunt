import { NextResponse } from "next/server";
import { getIndices } from "@/lib/market/indices";

export async function GET() {
    const data = await getIndices();
    return NextResponse.json(data, {
        headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" },
    });
}
