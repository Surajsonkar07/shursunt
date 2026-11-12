import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** True when the public Supabase URL and anon key are present. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// When Supabase is not configured we still create a client pointed at an unroutable
// placeholder so imports never crash; every query then fails fast and the UI shows
// its "not configured" state instead of a blank screen.
const url = supabaseUrl || "http://127.0.0.1:54321";
const key = supabaseAnonKey || "public-anon-key-not-configured";

const globalForSupabase = globalThis as unknown as {
    __shursuntSupabase?: ReturnType<typeof createBrowserClient>;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const supabase: any = globalForSupabase.__shursuntSupabase ?? createBrowserClient(url, key);

if (process.env.NODE_ENV !== "production") {
    globalForSupabase.__shursuntSupabase = supabase;
}
