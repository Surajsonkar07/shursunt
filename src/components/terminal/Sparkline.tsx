import { cn } from "@/lib/utils";

/** Tiny SVG sparkline. Pure render — safe in server components. */
export function Sparkline({
    data,
    width = 96,
    height = 28,
    className,
    tone,
}: {
    data?: number[];
    width?: number;
    height?: number;
    className?: string;
    tone?: "up" | "down" | "flat";
}) {
    if (!data || data.length < 2) return <div style={{ width, height }} className={className} aria-hidden />;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const span = max - min || 1;
    const step = width / (data.length - 1);
    const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`);
    const t = tone ?? (data[data.length - 1] >= data[0] ? "up" : "down");
    const stroke = t === "up" ? "var(--up)" : t === "down" ? "var(--down)" : "var(--muted-foreground)";
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn("overflow-visible", className)} aria-hidden>
            <polyline points={pts.join(" ")} fill="none" stroke={stroke} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
}
