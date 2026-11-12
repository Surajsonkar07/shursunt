import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type User } from "@supabase/supabase-js";

/**
 * Admin = app_metadata.role === "admin" (only settable with the service role key)
 * or an email listed in ADMIN_EMAILS (comma separated). user_metadata is NOT trusted:
 * every user can edit their own user_metadata.
 */
export function isAdminUser(user: Pick<User, "email" | "app_metadata"> | null | undefined): boolean {
    if (!user) return false;
    if (user.app_metadata?.role === "admin") return true;
    const list = (process.env.ADMIN_EMAILS || "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
    return Boolean(user.email && list.includes(user.email.toLowerCase()));
}

export async function getSessionUser(): Promise<User | null> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const store = await cookies();
    const sb = createServerClient(url, key, {
        cookies: {
            getAll: () => store.getAll(),
            setAll: () => {
                /* read-only here */
            },
        },
    });
    const { data } = await sb.auth.getUser();
    return data.user ?? null;
}

export function adminClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
