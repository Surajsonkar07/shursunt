import { NextResponse } from "next/server";

const BASE_URL = "https://stock.indianapi.in";

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);

    // Support both 'url' (full URL) and 'endpoint' (path-only) parameters
    let targetUrl = searchParams.get("url");
    const endpoint = searchParams.get("endpoint");

    if (endpoint) {
        // Build URL from endpoint + remaining params
        const extraParams = new URLSearchParams();
        searchParams.forEach((value, key) => {
            if (key !== "endpoint") extraParams.append(key, value);
        });
        const queryString = extraParams.toString();
        targetUrl = `${BASE_URL}/${endpoint}${queryString ? `?${queryString}` : ""}`;
    }

    if (!targetUrl) {
        return NextResponse.json({ error: "Missing url or endpoint parameter" }, { status: 400 });
    }

    // Security: exact https host allow-list (a substring check would let any URL containing the
    // domain through and leak the API key header to it).
    let parsed: URL;
    try {
        parsed = new URL(targetUrl);
    } catch {
        return NextResponse.json({ error: "Invalid url" }, { status: 400 });
    }
    const allowedHosts = ["stock.indianapi.in", "api.binance.com"];
    if (parsed.protocol !== "https:" || !allowedHosts.includes(parsed.hostname)) {
        return NextResponse.json({ error: "Forbidden target domain" }, { status: 403 });
    }
    targetUrl = parsed.toString();

    // Only the IndianAPI host gets the key.
    const API_KEY = parsed.hostname === "stock.indianapi.in" ? process.env.INDIAN_API_KEY : undefined;

    try {
        console.log(`[Proxy] Fetching: ${targetUrl}`);
        const res = await fetch(targetUrl, {
            headers: {
                "X-Api-Key": API_KEY || "",
                "Content-Type": "application/json"
            },
            next: { revalidate: 300 } // Cache for 5 minutes (300s) to avoid 429 Rate Limits
        });

        if (!res.ok) {
            const errorText = await res.text();
            console.error(`[Proxy Error] Target API returned ${res.status} for ${targetUrl}:`, errorText);
            return NextResponse.json({ error: `Target API returned ${res.status}`, detail: errorText }, { status: res.status });
        }

        const data = await res.json();
        return NextResponse.json(data);
    } catch (error: any) {
        console.error(`[Proxy Exception] ${targetUrl}:`, error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

