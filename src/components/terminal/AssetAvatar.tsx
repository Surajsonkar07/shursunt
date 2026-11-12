"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Coin logo when we have one, otherwise a two-letter monogram tinted from the symbol. */
export function AssetAvatar({ symbol, image, size = 28, className }: { symbol: string; image?: string | null; size?: number; className?: string }) {
    const [failed, setFailed] = useState(false);
    const s = (symbol || "?").replace(/USDT$/, "").toUpperCase();
    const hue = [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
    if (image && !failed) {
        return (
            // Remote coin logos come from many CDNs; a plain img avoids next/image domain churn.
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={image}
                alt=""
                width={size}
                height={size}
                loading="lazy"
                decoding="async"
                onError={() => setFailed(true)}
                className={cn("shrink-0 rounded-full bg-surface-2", className)}
                style={{ width: size, height: size }}
            />
        );
    }
    return (
        <span
            aria-hidden
            className={cn("num grid shrink-0 place-items-center rounded-full font-semibold", className)}
            style={{
                width: size,
                height: size,
                fontSize: Math.max(9, size * 0.36),
                background: `oklch(0.9 0.05 ${hue} / 0.35)`,
                color: `oklch(0.5 0.12 ${hue})`,
                boxShadow: `inset 0 0 0 1px oklch(0.6 0.08 ${hue} / 0.35)`,
            }}
        >
            {s.slice(0, 2)}
        </span>
    );
}
