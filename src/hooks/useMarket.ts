"use client";

import { useQuery } from "@tanstack/react-query";
import type { AssetType, IndexQuote, IntegrationStatus, MarketList } from "@/lib/market/types";
import type { IpoBoard } from "@/lib/market/ipo";

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return (await res.json()) as T;
}

export function useMarketList(type: AssetType, initial?: MarketList) {
    return useQuery({
        queryKey: ["market-list", type],
        queryFn: () => getJson<MarketList>(`/api/quotes?type=${type}`),
        initialData: initial,
        initialDataUpdatedAt: initial ? new Date(initial.updatedAt).getTime() : undefined,
        staleTime: 45_000,
        refetchInterval: 60_000,
        refetchIntervalInBackground: false,
    });
}

export function useIndices() {
    return useQuery({
        queryKey: ["indices"],
        queryFn: () => getJson<{ items: IndexQuote[]; live: boolean; error?: string }>("/api/indices"),
        staleTime: 45_000,
        refetchInterval: 60_000,
    });
}

export function useIpoBoard() {
    return useQuery({
        queryKey: ["ipo-board"],
        queryFn: () => getJson<IpoBoard & { success: boolean }>("/api/ipo"),
        staleTime: 5 * 60_000,
    });
}

export interface NewsItem {
    title: string;
    description: string;
    url: string;
    source: string;
    published_at: string;
    sentiment_score: number;
    sentiment_label: "BULLISH" | "BEARISH" | "NEUTRAL";
    related_symbols: string[];
}

export function useNews() {
    return useQuery({
        queryKey: ["news"],
        queryFn: () => getJson<{ items: NewsItem[]; updatedAt: string }>("/api/news"),
        staleTime: 5 * 60_000,
    });
}

export function useIntegrationStatus() {
    return useQuery({
        queryKey: ["integration-status"],
        queryFn: () => getJson<IntegrationStatus>("/api/status"),
        staleTime: 60_000,
        refetchInterval: 120_000,
    });
}
