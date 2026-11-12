import { AlertTriangle, CloudOff, Inbox, KeyRound, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

type Kind = "empty" | "error" | "offline" | "config";

const ICON = { empty: Inbox, error: AlertTriangle, offline: CloudOff, config: KeyRound } as const;

/** Panel-level state message. Always says what happened and what still works. */
export function DataState({
    kind = "empty",
    title,
    children,
    action,
    className,
    compact,
}: {
    kind?: Kind;
    title: string;
    children?: React.ReactNode;
    action?: React.ReactNode;
    className?: string;
    compact?: boolean;
}) {
    const Icon = ICON[kind];
    return (
        <div
            role={kind === "error" ? "alert" : "status"}
            className={cn("flex flex-col items-start gap-2 text-left", compact ? "p-3" : "p-5 sm:p-6", className)}
        >
            <div className="flex items-center gap-2">
                <Icon className={cn("size-4", kind === "error" ? "text-down" : kind === "config" ? "text-warn" : "text-muted-foreground")} aria-hidden />
                <p className="text-[13px] font-semibold text-foreground">{title}</p>
            </div>
            {children && <div className="max-w-prose text-[13px] leading-relaxed text-muted-foreground">{children}</div>}
            {action}
        </div>
    );
}

export function SampleBadge({ label = "Sample data", title }: { label?: string; title?: string }) {
    return (
        <Badge tone="warn" title={title ?? "Live source unavailable — showing a stored sample so the layout stays usable."}>
            {label}
        </Badge>
    );
}

export function LiveDot({ state = "live", label }: { state?: "live" | "stale" | "off"; label?: string }) {
    return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span
                aria-hidden
                className={cn(
                    "size-1.5 rounded-full",
                    state === "live" && "animate-pulse-dot bg-up",
                    state === "stale" && "bg-warn",
                    state === "off" && "bg-faint",
                )}
            />
            {label}
        </span>
    );
}

export function RetryButton({ onClick, label = "Retry" }: { onClick: () => void; label?: string }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium text-foreground hover:bg-surface-2"
        >
            <RefreshCw className="size-3.5" aria-hidden />
            {label}
        </button>
    );
}
