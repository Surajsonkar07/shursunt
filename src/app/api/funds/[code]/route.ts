import { NextResponse } from "next/server";
import { getFund } from "@/lib/market/funds";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
    const code = Number((await params).code);
    if (!Number.isInteger(code) || code <= 0) return NextResponse.json({ error: "Invalid scheme code" }, { status: 400 });
    try {
        const fund = await getFund(code);
        return NextResponse.json(fund, { headers: { "Cache-Control": "public, s-maxage=21600" } });
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 502 });
    }
}
