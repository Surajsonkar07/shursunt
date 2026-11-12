import "server-only";
import { AI_ENGINE_URL, pingEngine } from "./engine";
import type { IntegrationStatus } from "./types";

async function probe(url: string, timeoutMs = 2500, headers?: Record<string, string>): Promise<boolean> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers });
        return res.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(t);
    }
}

/** Reports which integrations are configured. Never returns secret values, only booleans. */
export async function getIntegrationStatus(): Promise<IntegrationStatus> {
    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const configured = Boolean(sbUrl && sbKey);

    const [engine, supabaseUp, yahoo, coingecko, binance] = await Promise.all([
        pingEngine(),
        configured ? probe(`${sbUrl}/auth/v1/health`, 3000, { apikey: sbKey! }) : Promise.resolve(null),
        probe("https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=1d&interval=1d"),
        probe("https://api.coingecko.com/api/v3/ping"),
        probe("https://api.binance.com/api/v3/ping"),
    ]);

    return {
        supabase: { configured, reachable: supabaseUp },
        serviceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        openrouter: Boolean(process.env.OPENROUTER_API_KEY),
        indianApi: Boolean(process.env.INDIAN_API_KEY),
        mailjet: Boolean(process.env.MAILJET_API_KEY && process.env.MAILJET_SECRET_KEY),
        cronSecret: Boolean(process.env.CRON_SECRET),
        pythonEngine: { url: AI_ENGINE_URL, online: engine.online, detail: engine.detail },
        marketFeeds: { yahoo, coingecko, binance },
        checkedAt: new Date().toISOString(),
    };
}
