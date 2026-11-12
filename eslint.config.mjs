import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        // Legacy model / data-ingestion code parses untyped third-party JSON (Yahoo, Groww,
        // Binance, RSS). `any` is tolerated there as a warning; new code stays strict.
        files: ["src/lib/ml/**", "src/lib/data/**", "src/lib/*.ts", "src/app/api/**"],
        rules: { "@typescript-eslint/no-explicit-any": "warn" },
    },
    globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/**", "scripts/**", "ai_engine/**", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
