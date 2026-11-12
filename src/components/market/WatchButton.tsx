"use client";

import { Star } from "lucide-react";
import { useWatchlist } from "@/hooks/useWatchlist";
import type { Quote } from "@/lib/market/types";
import { cn } from "@/lib/utils";

export function WatchButton({ quote, className, withLabel }: { quote: Quote; className?: string; withLabel?: boolean }) {
    const { has, toggle } = useWatchlist();
    const on = has(quote.asset_type, quote.symbol);
    return (
        <button
            type="button"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggle(quote);
            }}
            aria-pressed={on}
            aria-label={on ? `Remove ${quote.symbol} from watchlist` : `Add ${quote.symbol} to watchlist`}
            title={on ? "Remove from watchlist" : "Add to watchlist"}
            className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-sm text-muted-foreground transition-colors hover:text-primary",
                withLabel ? "h-9 border px-3 text-[13px] font-medium hover:bg-surface-2" : "size-8 hover:bg-surface-2",
                on && "text-primary",
                className,
            )}
        >
            <Star className={cn("size-4 transition-transform duration-150", on && "scale-110 fill-current")} aria-hidden />
            {withLabel && (on ? "Watching" : "Watch")}
        </button>
    );
}
