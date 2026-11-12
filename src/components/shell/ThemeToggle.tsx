"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONS = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
] as const;

/** Three-way theme switch. Renders a stable placeholder until mounted to avoid hydration drift. */
export function ThemeToggle({ className, compact }: { className?: string; compact?: boolean }) {
    const { theme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => setMounted(true), []);
    const current = mounted ? theme ?? "system" : "system";

    if (compact) {
        const idx = OPTIONS.findIndex((o) => o.value === current);
        const next = OPTIONS[(idx + 1) % OPTIONS.length];
        const Icon = OPTIONS[idx]?.icon ?? Monitor;
        return (
            <button
                type="button"
                onClick={() => setTheme(next.value)}
                aria-label={`Theme: ${OPTIONS[idx]?.label ?? "System"}. Switch to ${next.label}`}
                title={`Theme: ${OPTIONS[idx]?.label ?? "System"}`}
                className={cn("grid size-9 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground", className)}
            >
                <Icon className="size-4" />
            </button>
        );
    }

    return (
        <div role="radiogroup" aria-label="Colour theme" className={cn("inline-flex rounded-sm border bg-surface-2 p-0.5", className)}>
            {OPTIONS.map(({ value, label, icon: Icon }) => (
                <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={current === value}
                    aria-label={label}
                    title={label}
                    onClick={() => setTheme(value)}
                    className={cn(
                        "grid h-7 w-8 place-items-center rounded-[3px] transition-colors",
                        current === value ? "bg-surface text-foreground shadow-[0_1px_0_var(--border-strong)]" : "text-muted-foreground hover:text-foreground",
                    )}
                >
                    <Icon className="size-3.5" />
                </button>
            ))}
        </div>
    );
}
