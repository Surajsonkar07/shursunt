"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { changeTone, fmtPct, fmtPrice } from "@/lib/format";
import type { AssetType } from "@/lib/market/types";

/** Price that briefly flashes green/red when it changes. */
export function PriceCell({ value, type, className }: { value: number | null | undefined; type: AssetType; className?: string }) {
    const prev = useRef(value);
    const [flash, setFlash] = useState<"up" | "down" | null>(null);
    useEffect(() => {
        if (prev.current != null && value != null && value !== prev.current) {
            setFlash(value > prev.current ? "up" : "down");
            const t = setTimeout(() => setFlash(null), 700);
            prev.current = value;
            return () => clearTimeout(t);
        }
        prev.current = value;
    }, [value]);
    return (
        <span
            className={cn(
                "num rounded-[3px] px-0.5",
                flash === "up" && "animate-flash-up",
                flash === "down" && "animate-flash-down",
                className,
            )}
        >
            {fmtPrice(value, type)}
        </span>
    );
}

export function Change({ value, className, showArrow = true, digits = 2 }: { value: number | null | undefined; className?: string; showArrow?: boolean; digits?: number }) {
    const tone = changeTone(value);
    return (
        <span
            className={cn(
                "num inline-flex items-center gap-0.5 whitespace-nowrap",
                tone === "up" && "text-up",
                tone === "down" && "text-down",
                tone === "flat" && "text-muted-foreground",
                className,
            )}
        >
            {showArrow && tone !== "flat" && <span aria-hidden className="text-[0.8em]">{tone === "up" ? "▲" : "▼"}</span>}
            {fmtPct(value, digits)}
        </span>
    );
}

export function ChangePill({ value, className }: { value: number | null | undefined; className?: string }) {
    const tone = changeTone(value);
    return (
        <span
            className={cn(
                "num inline-flex min-w-[64px] justify-end rounded-sm px-1.5 py-0.5 text-xs font-medium",
                tone === "up" && "bg-up-soft text-up",
                tone === "down" && "bg-down-soft text-down",
                tone === "flat" && "bg-surface-2 text-muted-foreground",
                className,
            )}
        >
            {fmtPct(value)}
        </span>
    );
}
