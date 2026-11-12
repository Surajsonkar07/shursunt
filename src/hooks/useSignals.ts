"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase-browser";
import { useAuth } from "@/context/AuthContext";
import { rowFromDb, rowFromResult, type SignalResult, type SignalRow } from "@/lib/market/signal";
import type { AssetType } from "@/lib/market/types";

const SESSION_KEY = "shursunt.signals.v1";

function readSession(): SignalRow[] {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY) || "[]") as SignalRow[];
    } catch {
        return [];
    }
}
function pushSession(row: SignalRow) {
    try {
        const next = [row, ...readSession().filter((r) => r.id !== row.id)].slice(0, 60);
        localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
        /* ignore */
    }
}

/** IST calendar date (YYYY-MM-DD) */
export function istToday(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function istDayBounds(date: string) {
    const start = new Date(`${date}T00:00:00+05:30`).getTime();
    return { from: new Date(start).toISOString(), to: new Date(start + 86_400_000 - 1).toISOString() };
}

/**
 * Signal history for a day. Signed-in users read their saved rows (plus the shared system rows);
 * everyone also sees the runs from this browser so a guest's work does not vanish.
 */
export function useSignalHistory(type: AssetType, date?: string) {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["signal-history", type, date ?? "recent", user?.id ?? "guest"],
        queryFn: async (): Promise<{ rows: SignalRow[]; dbError?: string }> => {
            const local = readSession().filter((r) => r.type === type && (!date || istDayBoundsContains(date, r.created_at)));
            if (!user) return { rows: local };
            const table = type === "stock" ? "stock_predictions" : "crypto_predictions";
            const SYSTEM = "00000000-0000-0000-0000-000000000000";
            const sb = await getSupabase();
            let q = sb.from(table).select("*").or(`user_id.eq.${user.id},user_id.eq.${SYSTEM}`).order("created_at", { ascending: false });
            if (date) {
                const { from, to } = istDayBounds(date);
                q = q.gte("created_at", from).lte("created_at", to).limit(500);
            } else {
                q = q.limit(100);
            }
            const { data, error } = await q;
            if (error) return { rows: local, dbError: error.message };
            const saved: SignalRow[] = (data ?? []).map((p: unknown) => rowFromDb(p, type));
            const ids = new Set(saved.map((s) => s.id));
            return { rows: [...local.filter((l) => !ids.has(l.id) && l.source === "session"), ...saved] };
        },
        staleTime: 60_000,
    });
}

function istDayBoundsContains(date: string, iso: string) {
    const { from, to } = istDayBounds(date);
    return iso >= from && iso <= to;
}

export interface RunSignalInput {
    symbol: string;
    type: AssetType;
    timeframe: string;
    currentPrice?: number;
}

export function useRunSignal() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (input: RunSignalInput): Promise<{ result: SignalResult; saved: boolean; row: SignalRow }> => {
            const res = await fetch("/api/predict", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    symbol: input.symbol,
                    coinId: input.symbol,
                    coinName: input.symbol,
                    type: input.type,
                    timeframe: input.timeframe,
                    currentPrice: input.currentPrice,
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.success) throw new Error(json.error || `Analysis failed (HTTP ${res.status})`);
            const result = json.prediction as SignalResult;
            const row = rowFromResult(result, input.symbol);
            pushSession({ ...row, detail: undefined });
            return { result, saved: Boolean(json.saved), row };
        },
        onSuccess: ({ result, saved }, input) => {
            toast.success(`${input.symbol.toUpperCase()}: ${result.signal} · ${Math.round(result.confidence)}% confidence`, {
                description: saved ? "Saved to your signal history." : "Kept in this browser (sign in to save).",
            });
            void qc.invalidateQueries({ queryKey: ["signal-history"] });
        },
        onError: (e, input) => {
            toast.error(`Could not analyse ${input.symbol.toUpperCase()}`, { description: (e as Error).message });
        },
    });
}
