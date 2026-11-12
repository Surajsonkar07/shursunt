"use client";

import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getSupabase } from "@/lib/supabase-browser";
import { useAuth } from "@/context/AuthContext";
import type { AssetType, Quote } from "@/lib/market/types";

export interface WatchItem {
    id: string; // row id (db) or symbol key (local)
    coin_id: string;
    symbol: string;
    name: string;
    asset_type: AssetType;
    image?: string | null;
    added_price?: number;
    created_at: string;
}

const LOCAL_KEY = "shursunt.watchlist.v2";

function readLocal(): WatchItem[] {
    try {
        const raw = localStorage.getItem(LOCAL_KEY);
        return raw ? (JSON.parse(raw) as WatchItem[]) : [];
    } catch {
        return [];
    }
}
function writeLocal(items: WatchItem[]) {
    try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
    } catch {
        /* storage full / private mode */
    }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromRow(row: any): WatchItem {
    const data = row.coin_data ?? {};
    const symbol = String(data.symbol ?? row.symbol ?? row.coin_id ?? "").toUpperCase().replace(/USDT$/, "");
    return {
        id: String(row.id),
        coin_id: String(row.coin_id ?? data.id ?? symbol),
        symbol,
        name: data.name ?? row.name ?? symbol,
        asset_type: (row.asset_type ?? data.asset_type ?? "crypto") as AssetType,
        image: data.image ?? null,
        added_price: Number(data.current_price ?? 0) || undefined,
        created_at: row.created_at ?? new Date().toISOString(),
    };
}

export const keyOf = (type: AssetType, symbol: string) => `${type}:${symbol.toUpperCase().replace(/USDT$/, "")}`;

export function useWatchlist() {
    const { user, isGuest } = useAuth();
    const qc = useQueryClient();
    const mode: "db" | "local" = user ? "db" : "local";
    const queryKey = useMemo(() => ["watchlist-v2", mode, user?.id ?? "local"], [mode, user?.id]);

    const query = useQuery({
        queryKey,
        queryFn: async (): Promise<WatchItem[]> => {
            if (mode === "local") return readLocal();
            const { data, error } = await (await getSupabase())
                .from("watchlist")
                .select("*")
                .eq("user_id", user!.id)
                .order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return (data ?? []).map(fromRow);
        },
        staleTime: 30_000,
    });

    const items = useMemo(() => query.data ?? [], [query.data]);
    const keys = useMemo(() => new Set(items.map((i) => keyOf(i.asset_type, i.symbol))), [items]);
    const has = useCallback((type: AssetType, symbol: string) => keys.has(keyOf(type, symbol)), [keys]);

    const add = useMutation({
        mutationFn: async (q: Quote) => {
            const item: WatchItem = {
                id: keyOf(q.asset_type, q.symbol),
                coin_id: q.id,
                symbol: q.symbol.toUpperCase(),
                name: q.name,
                asset_type: q.asset_type,
                image: q.image,
                added_price: q.current_price,
                created_at: new Date().toISOString(),
            };
            if (mode === "local") {
                const next = [item, ...readLocal().filter((i) => keyOf(i.asset_type, i.symbol) !== item.id)];
                writeLocal(next);
                return next;
            }
            const { error } = await (await getSupabase()).from("watchlist").insert({
                user_id: user!.id,
                coin_id: q.id,
                coin_data: { id: q.id, symbol: q.symbol, name: q.name, image: q.image, current_price: q.current_price, asset_type: q.asset_type },
                asset_type: q.asset_type,
            });
            if (error) throw new Error(error.message);
            return null;
        },
        onMutate: async (q) => {
            await qc.cancelQueries({ queryKey });
            const prev = qc.getQueryData<WatchItem[]>(queryKey) ?? [];
            qc.setQueryData<WatchItem[]>(queryKey, [
                { id: `tmp-${q.symbol}`, coin_id: q.id, symbol: q.symbol, name: q.name, asset_type: q.asset_type, image: q.image, added_price: q.current_price, created_at: new Date().toISOString() },
                ...prev,
            ]);
            return { prev };
        },
        onError: (e, q, ctx) => {
            if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
            toast.error(`Could not add ${q.symbol}`, { description: (e as Error).message });
        },
        onSuccess: (_d, q) => {
            toast.success(`${q.symbol} added to watchlist`, { description: mode === "local" ? "Saved in this browser." : undefined });
        },
        onSettled: () => qc.invalidateQueries({ queryKey }),
    });

    const remove = useMutation({
        mutationFn: async (target: { type: AssetType; symbol: string }) => {
            const k = keyOf(target.type, target.symbol);
            if (mode === "local") {
                writeLocal(readLocal().filter((i) => keyOf(i.asset_type, i.symbol) !== k));
                return;
            }
            const row = items.find((i) => keyOf(i.asset_type, i.symbol) === k);
            if (!row) return;
            const { error } = await (await getSupabase()).from("watchlist").delete().eq("id", row.id);
            if (error) throw new Error(error.message);
        },
        onMutate: async (target) => {
            await qc.cancelQueries({ queryKey });
            const prev = qc.getQueryData<WatchItem[]>(queryKey) ?? [];
            const k = keyOf(target.type, target.symbol);
            qc.setQueryData<WatchItem[]>(queryKey, prev.filter((i) => keyOf(i.asset_type, i.symbol) !== k));
            return { prev };
        },
        onError: (e, t, ctx) => {
            if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
            toast.error(`Could not remove ${t.symbol}`, { description: (e as Error).message });
        },
        onSuccess: (_d, t) => toast(`${t.symbol} removed from watchlist`),
        onSettled: () => qc.invalidateQueries({ queryKey }),
    });

    const addMutate = add.mutate;
    const removeMutate = remove.mutate;
    const toggle = useCallback(
        (q: Quote) => {
            if (has(q.asset_type, q.symbol)) removeMutate({ type: q.asset_type, symbol: q.symbol });
            else addMutate(q);
        },
        [has, addMutate, removeMutate],
    );

    return { items, has, toggle, add, remove, mode, isGuest, isLoading: query.isLoading, error: query.error as Error | null };
}
