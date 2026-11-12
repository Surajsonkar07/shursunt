import { cn } from "@/lib/utils";

/** ShursunT mark: a sun disc cut by a rising candle. */
export function LogoMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
            <rect width="32" height="32" rx="7" fill="var(--primary)" />
            <circle cx="16" cy="17" r="8.5" fill="var(--primary-foreground)" opacity="0.18" />
            <path d="M7 22.5h18" stroke="var(--primary-foreground)" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="10" y="13" width="3.2" height="7" rx="0.8" fill="var(--primary-foreground)" />
            <path d="M11.6 10.5v2.5M11.6 20v1.5" stroke="var(--primary-foreground)" strokeWidth="1.2" strokeLinecap="round" />
            <rect x="17.8" y="9" width="3.2" height="9.5" rx="0.8" fill="var(--primary-foreground)" />
            <path d="M19.4 6.8v2.2M19.4 18.5v2.5" stroke="var(--primary-foreground)" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
    );
}

export function Wordmark({ className }: { className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-2", className)}>
            <LogoMark />
            <span className="font-display text-[17px] font-bold tracking-tight">
                Shursun<span className="text-primary">T</span>
            </span>
        </span>
    );
}
