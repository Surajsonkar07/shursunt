"use client";

import { cn } from "@/lib/utils";

/** Compact segmented control for timeframes, asset types and tabs. Keyboard: arrow keys. */
export function Segmented<T extends string>({
    value,
    onChange,
    options,
    size = "sm",
    className,
    label,
}: {
    value: T;
    onChange: (v: T) => void;
    options: readonly { value: T; label: React.ReactNode; count?: number }[];
    size?: "xs" | "sm";
    className?: string;
    label: string;
}) {
    const idx = options.findIndex((o) => o.value === value);
    return (
        <div
            role="radiogroup"
            aria-label={label}
            className={cn("inline-flex items-center gap-px rounded-sm border bg-surface-2 p-0.5", className)}
            onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
                onChange(options[next].value);
                const btn = (e.currentTarget.children[next] as HTMLElement | undefined);
                btn?.focus();
            }}
        >
            {options.map((o) => {
                const active = o.value === value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onChange(o.value)}
                        className={cn(
                            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[3px] font-medium transition-colors duration-150",
                            size === "xs" ? "h-6 px-2 text-[11px]" : "h-7 px-2.5 text-xs",
                            "min-w-9 justify-center",
                            active ? "bg-surface text-foreground shadow-[0_1px_0_var(--border-strong)]" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {o.label}
                        {o.count != null && <span className="num text-[10px] text-faint">{o.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}
