import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/market/status";

export const dynamic = "force-dynamic";

/** Which integrations are configured / reachable. Booleans only — never secret values. */
export async function GET() {
    const status = await getIntegrationStatus();
    return NextResponse.json(status, { headers: { "Cache-Control": "private, max-age=30" } });
}
