"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import { Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { NAV } from "./nav";
import { useAuth } from "@/context/AuthContext";
import type { MarketList } from "@/lib/market/types";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { Change } from "@/components/terminal/Price";
import { fmtPrice } from "@/lib/format";

/** Ctrl/Cmd+K palette: jump to any page or any instrument the app has loaded. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
    const router = useRouter();
    const qc = useQueryClient();
    const { user, isAdmin } = useAuth();
    const [query, setQuery] = useState("");

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                onOpenChange(!open);
            }
            if (e.key === "/" && !open && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
                e.preventDefault();
                onOpenChange(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onOpenChange]);

    // Instruments come from whatever market lists are already in the query cache (warmed by the shell).
    const instruments = useMemo(() => {
        if (!open) return [];
        const stock = qc.getQueryData<MarketList>(["market-list", "stock"])?.items ?? [];
        const crypto = qc.getQueryData<MarketList>(["market-list", "crypto"])?.items ?? [];
        return [...stock, ...crypto];
    }, [open, qc]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return instruments.slice(0, 8);
        return instruments
            .filter((i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
            .sort((a, b) => Number(b.symbol.toLowerCase().startsWith(q)) - Number(a.symbol.toLowerCase().startsWith(q)))
            .slice(0, 30);
    }, [instruments, query]);

    const go = (href: string) => {
        onOpenChange(false);
        setQuery("");
        router.push(href);
    };

    const pages = NAV.filter((n) => (!n.signedInOnly || user) && (!n.adminOnly || isAdmin));

    return (
        <D.Root open={open} onOpenChange={onOpenChange}>
            <D.Portal>
                <D.Overlay className="sheet-overlay fixed inset-0 z-50 bg-black/45" />
                <D.Content
                    className="sheet-overlay fixed left-1/2 top-[12%] z-50 w-[min(94vw,560px)] -translate-x-1/2 overflow-hidden rounded-lg border bg-surface shadow-float"
                    aria-describedby={undefined}
                >
                    <D.Title className="sr-only">Search</D.Title>
                    <Command shouldFilter={false} label="Search instruments and pages" className="flex flex-col">
                        <div className="flex items-center gap-2 border-b px-3">
                            <Search className="size-4 text-muted-foreground" aria-hidden />
                            <Command.Input
                                value={query}
                                onValueChange={setQuery}
                                placeholder="Search RELIANCE, BTC, or a page…"
                                className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-faint"
                            />
                            <kbd className="num rounded-sm border px-1.5 text-[10px] text-muted-foreground">Esc</kbd>
                        </div>
                        <Command.List className="max-h-[min(60dvh,420px)] overflow-y-auto p-1.5">
                            <Command.Empty className="px-3 py-6 text-center text-[13px] text-muted-foreground">
                                No match. Instruments appear here once a market list has loaded.
                            </Command.Empty>
                            {filtered.length > 0 && (
                                <Command.Group heading="Instruments" className="[&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                                    {filtered.map((i) => (
                                        <Command.Item
                                            key={`${i.asset_type}-${i.symbol}`}
                                            value={`${i.asset_type}-${i.symbol}`}
                                            onSelect={() => go(`/market/${encodeURIComponent(i.asset_type === "crypto" ? i.symbol : i.symbol)}?type=${i.asset_type}`)}
                                            className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-2 aria-selected:bg-surface-2"
                                        >
                                            <AssetAvatar symbol={i.symbol} image={i.image} size={24} />
                                            <div className="min-w-0 flex-1">
                                                <div className="num text-[13px] font-semibold">{i.symbol}</div>
                                                <div className="truncate text-[11px] text-muted-foreground">{i.name}</div>
                                            </div>
                                            <div className="text-right">
                                                <div className="num text-[13px]">{fmtPrice(i.current_price, i.asset_type)}</div>
                                                <Change value={i.price_change_percentage_24h} className="text-[11px]" showArrow={false} />
                                            </div>
                                        </Command.Item>
                                    ))}
                                </Command.Group>
                            )}
                            <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                                {pages
                                    .filter((p) => !query || p.fallback.toLowerCase().includes(query.toLowerCase()) || p.href.includes(query.toLowerCase()))
                                    .map((p) => (
                                        <Command.Item
                                            key={p.href}
                                            value={p.href}
                                            onSelect={() => go(p.href)}
                                            className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-2 text-[13px] aria-selected:bg-surface-2"
                                        >
                                            <p.icon className="size-4 text-muted-foreground" aria-hidden />
                                            {p.fallback}
                                        </Command.Item>
                                    ))}
                            </Command.Group>
                        </Command.List>
                    </Command>
                </D.Content>
            </D.Portal>
        </D.Root>
    );
}
