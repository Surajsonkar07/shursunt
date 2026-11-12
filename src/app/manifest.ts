import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        id: "/",
        name: "ShursunT — market analysis terminal",
        short_name: "ShursunT",
        description: "Live NSE and crypto prices, charts, model-driven signals, IPO and mutual fund tracking. Analysis only.",
        start_url: "/dashboard",
        scope: "/",
        display: "standalone",
        orientation: "any",
        background_color: "#141619",
        theme_color: "#141619",
        categories: ["finance", "productivity"],
        icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
            { name: "Signals", url: "/predictions", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
            { name: "Screener", url: "/market", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
            { name: "Watchlist", url: "/watchlist", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
        ],
    };
}
