import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
    reactStrictMode: true,
    poweredByHeader: false,
    // Server-only ML libraries stay out of the client bundle and the bundler.
    serverExternalPackages: ["@tensorflow/tfjs", "synaptic", "yahoo-finance2"],
    images: {
        remotePatterns: [
            { protocol: "https", hostname: "coin-images.coingecko.com" },
            { protocol: "https", hostname: "assets.coingecko.com" },
            { protocol: "https", hostname: "assets-netstorage.groww.in" },
            { protocol: "https", hostname: "*.supabase.co" },
            { protocol: "https", hostname: "images.unsplash.com" },
        ],
    },
    experimental: {
        optimizePackageImports: ["lucide-react", "motion", "radix-ui"],
    },
    async headers() {
        return [
            {
                source: "/(.*)",
                headers: [
                    { key: "X-Content-Type-Options", value: "nosniff" },
                    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                    { key: "X-Frame-Options", value: "DENY" },
                    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
                ],
            },
        ];
    },
};

const withNextIntl = createNextIntlPlugin();

export default withSerwist(withNextIntl(nextConfig));
