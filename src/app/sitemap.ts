import type { MetadataRoute } from "next";
import { getTopCoins } from "@/lib/coingecko";
import { blogPosts } from "@/lib/mock/blogItems";

const BASE = process.env.NEXT_PUBLIC_SITE_URL || "https://shursunt.com";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date();
    const staticRoutes: MetadataRoute.Sitemap = [
        { url: BASE, lastModified: now, changeFrequency: "daily", priority: 1 },
        { url: `${BASE}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
        { url: `${BASE}/login`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
        { url: `${BASE}/signup`, lastModified: now, changeFrequency: "yearly", priority: 0.5 },
    ];
    const posts = blogPosts.map((p) => ({ url: `${BASE}/blog/${p.slug}`, lastModified: new Date(p.date), changeFrequency: "monthly" as const, priority: 0.6 }));
    const coins = (await getTopCoins(50)).map((c) => ({ url: `${BASE}/price-prediction/${c.id}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.6 }));
    return [...staticRoutes, ...posts, ...coins];
}
