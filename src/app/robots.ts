import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_SITE_URL || "https://shursunt.com";

export default function robots(): MetadataRoute.Robots {
    return {
        rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/settings", "/billing"] },
        sitemap: `${BASE}/sitemap.xml`,
    };
}
