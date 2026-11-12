"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase-browser";
import { enterGuestMode, guestModeEnabled, isGuestCookieSet, leaveGuestMode } from "@/lib/guest";

type Profile = {
    id: string;
    email: string;
    username: string | null;
    full_name: string | null;
    avatar_url: string | null;
};

type AuthContextType = {
    user: User | null;
    session: Session | null;
    profile: Profile | null;
    loading: boolean;
    /** Supabase env vars are present */
    configured: boolean;
    /** Browsing without an account (watchlist in this browser, signals not saved) */
    isGuest: boolean;
    isAdmin: boolean;
    /** Supabase could not be reached (DNS block, outage, offline) */
    isNetworkBlocked: boolean;
    signOut: () => Promise<void>;
    startGuest: () => void;
};

const AuthContext = createContext<AuthContextType>({
    user: null,
    session: null,
    profile: null,
    loading: true,
    configured: isSupabaseConfigured,
    isGuest: false,
    isAdmin: false,
    isNetworkBlocked: false,
    signOut: async () => {},
    startGuest: () => {},
});

const INACTIVITY_MS = 30 * 60 * 1000;

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [loading, setLoading] = useState(isSupabaseConfigured);
    const [isNetworkBlocked, setIsNetworkBlocked] = useState(false);
    const [guestCookie, setGuestCookie] = useState(false);

    useEffect(() => {
        // Reading a cookie is a browser-only external source; sync it once on mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setGuestCookie(isGuestCookieSet());
    }, []);

    const loadProfile = useCallback(async (uid: string) => {
        try {
            const { data } = await (await getSupabase()).from("profiles").select("*").eq("id", uid).maybeSingle();
            setProfile(data ?? null);
        } catch {
            setProfile(null);
        }
    }, []);

    useEffect(() => {
        if (!isSupabaseConfigured) return;
        let mounted = true;

        (async () => {
            try {
                const { data, error } = await (await getSupabase()).auth.getSession();
                if (!mounted) return;
                if (error) throw error;
                setIsNetworkBlocked(false);
                setSession(data.session);
                setUser(data.session?.user ?? null);
                if (data.session?.user) await loadProfile(data.session.user.id);
            } catch (error) {
                const e = error as { message?: string; name?: string; status?: number };
                if (mounted && (e.message?.includes("Failed to fetch") || e.name === "TypeError" || e.status === 0)) {
                    setIsNetworkBlocked(true);
                }
            } finally {
                if (mounted) setLoading(false);
            }
        })();

        let unsubscribe: (() => void) | null = null;
        void getSupabase().then((sb) => {
            if (!mounted) return;
            const { data: listener } = sb.auth.onAuthStateChange((_event: string, s: Session | null) => {
                if (!mounted) return;
                setSession(s);
                setUser(s?.user ?? null);
                if (s?.user) {
                    leaveGuestMode();
                    setGuestCookie(false);
                    void loadProfile(s.user.id);
                } else {
                    setProfile(null);
                }
                setLoading(false);
            });
            unsubscribe = () => listener.subscription.unsubscribe();
        });

        return () => {
            mounted = false;
            unsubscribe?.();
        };
    }, [loadProfile]);

    const signOut = useCallback(async () => {
        try {
            if (isSupabaseConfigured) await (await getSupabase()).auth.signOut();
        } catch {
            /* ignore */
        } finally {
            leaveGuestMode();
            setUser(null);
            setSession(null);
            setProfile(null);
            // Full reload so every cached query and the Supabase client start clean.
            window.location.assign(`${window.location.origin}/login`);
        }
    }, []);

    const startGuest = useCallback(() => {
        enterGuestMode();
        setGuestCookie(true);
    }, []);

    // Auto sign-out after 30 minutes without activity (signed-in users only).
    useEffect(() => {
        if (!user) return;
        let timeoutId: ReturnType<typeof setTimeout>;
        const reset = () => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => void signOut(), INACTIVITY_MS);
        };
        const events = ["mousedown", "keydown", "scroll", "touchstart"] as const;
        events.forEach((ev) => document.addEventListener(ev, reset, { passive: true }));
        reset();
        return () => {
            clearTimeout(timeoutId);
            events.forEach((ev) => document.removeEventListener(ev, reset));
        };
    }, [user, signOut]);

    const isGuest = !user && guestModeEnabled() && (guestCookie || !isSupabaseConfigured);
    // Only a hint for showing the Admin link; the server re-checks (app_metadata or ADMIN_EMAILS).
    const isAdmin = user?.app_metadata?.role === "admin";

    return (
        <AuthContext.Provider
            value={{
                user,
                session,
                profile,
                loading,
                configured: isSupabaseConfigured,
                isGuest,
                isAdmin,
                isNetworkBlocked,
                signOut,
                startGuest,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
