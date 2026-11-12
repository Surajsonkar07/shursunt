/**
 * In-memory fixed-window request limiter for API routes (per server instance).
 * Good enough to stop a single client hammering the slow prediction engines.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, max: number, windowMs: number): { allowed: boolean; retryAfterMs: number } {
    const now = Date.now();
    const b = buckets.get(key);
    if (!b || b.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        if (buckets.size > 5000) {
            for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
        }
        return { allowed: true, retryAfterMs: 0 };
    }
    b.count += 1;
    return { allowed: b.count <= max, retryAfterMs: Math.max(0, b.resetAt - now) };
}

export function clientKey(req: Request): string {
    return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
