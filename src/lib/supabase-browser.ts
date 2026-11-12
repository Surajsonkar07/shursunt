"use client";

/**
 * Lazily loaded Supabase browser client. The SDK is ~200 KB of JavaScript, so it is
 * fetched after first paint instead of shipping in every page's initial bundle.
 */
export const isSupabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;
let pending: Promise<Client> | null = null;

export function getSupabase(): Promise<Client> {
    if (!pending) pending = import("./supabase").then((m) => m.supabase);
    return pending;
}
