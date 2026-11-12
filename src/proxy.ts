import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { GUEST_COOKIE, guestModeEnabled } from "./lib/guest";

const handleI18nRouting = createMiddleware(routing);

const PROTECTED = ["dashboard", "crypto", "market", "settings", "predictions", "stocks", "watchlist", "billing", "admin", "top-picks", "ipo", "mutual-funds"];
const SIGNED_IN_ONLY = ["admin", "billing", "settings"];
const AUTH_PAGES = ["login", "signup"];

/** "/hi/market/BTC" → "market" */
function firstSegment(pathname: string): string {
    const parts = pathname.split("/").filter(Boolean);
    if (parts[0] && (routing.locales as readonly string[]).includes(parts[0])) parts.shift();
    return parts[0] ?? "";
}

function localePrefix(pathname: string): string {
    const first = pathname.split("/").filter(Boolean)[0];
    return first && (routing.locales as readonly string[]).includes(first) && first !== routing.defaultLocale ? `/${first}` : "";
}

export async function proxy(request: NextRequest) {
    const response = handleI18nRouting(request);
    const path = request.nextUrl.pathname;
    const seg = firstSegment(path);
    const isProtected = PROTECTED.includes(seg);
    const isAuthPage = AUTH_PAGES.includes(seg);
    if (!isProtected && !isAuthPage) return response;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const isGuest = guestModeEnabled() && request.cookies.get(GUEST_COOKIE)?.value === "1";

    const toLogin = () => {
        const url = request.nextUrl.clone();
        url.pathname = `${localePrefix(path)}/login`;
        url.search = `?next=${encodeURIComponent(path)}`;
        return NextResponse.redirect(url);
    };

    // Without Supabase there is no sign-in: analysis pages run in guest mode,
    // account pages show their own "not configured" state.
    if (!supabaseUrl || !supabaseKey) return response;

    let userId: string | null = null;
    try {
        const supabase = createServerClient(supabaseUrl, supabaseKey, {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
                    cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
                },
            },
        });
        const { data } = await Promise.race([
            supabase.auth.getUser(),
            new Promise<{ data: { user: null } }>((resolve) => setTimeout(() => resolve({ data: { user: null } }), 4000)),
        ]);
        userId = data.user?.id ?? null;
    } catch {
        userId = null;
    }

    if (isProtected && !userId) {
        if (isGuest && !SIGNED_IN_ONLY.includes(seg)) return response;
        return toLogin();
    }

    if (isAuthPage && userId) {
        const url = request.nextUrl.clone();
        url.pathname = `${localePrefix(path)}/dashboard`;
        url.search = "";
        return NextResponse.redirect(url);
    }

    return response;
}

export const config = {
    matcher: [
        "/((?!api|serwist|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|~offline|icons|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|json|js|css|woff2?)$).*)",
    ],
};
