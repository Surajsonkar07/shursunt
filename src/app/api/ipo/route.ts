import { NextResponse } from "next/server";
import { getIpoBoard } from "@/lib/market/ipo";

/**
 * IPO board: Groww live page → last good fetch → Supabase `ipos` → labelled snapshot.
 * Only fields the source actually provides are filled; everything else is null.
 */
export async function GET() {
    const board = await getIpoBoard();
    return NextResponse.json(
        { success: true, ...board },
        { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
}
