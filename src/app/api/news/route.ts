import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { fetchMarketNewsSentiment } from "@/lib/data/newsSentimentService";

const getNews = unstable_cache(
    async () => {
        const items = await fetchMarketNewsSentiment(false);
        return { items: items.sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 24), updatedAt: new Date().toISOString() };
    },
    ["market-news-v2"],
    { revalidate: 600 },
);

/** Headlines from Moneycontrol / Economic Times RSS, scored with the keyword sentiment model. */
export async function GET() {
    const data = await getNews();
    return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } });
}
