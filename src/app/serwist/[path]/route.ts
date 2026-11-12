import { createSerwistRoute } from "@serwist/turbopack";

// A new revision per build so the offline page is re-cached after each deploy.
const revision = process.env.VERCEL_GIT_COMMIT_SHA || `${Date.now()}`;

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
    additionalPrecacheEntries: [{ url: "/~offline", revision }],
    swSrc: "src/sw/sw.ts",
    useNativeEsbuild: true,
});
