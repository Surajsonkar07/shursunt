import { cn } from "@/lib/utils";
import type { BlogPost } from "@/lib/mock/blogItems";

const TONE: Record<BlogPost["category"], string> = {
    Analysis: "var(--primary)",
    News: "var(--accent)",
    Education: "var(--up)",
};

/** Typographic cover generated from the post itself — no remote photo to break. */
export function BlogCover({ post, className, large }: { post: BlogPost; className?: string; large?: boolean }) {
    const tone = TONE[post.category];
    const symbols = post.mentionedCoins.map((c) => c.symbol).slice(0, 3);
    return (
        <div
            aria-hidden
            className={cn("relative overflow-hidden rounded-md border bg-surface-2", className)}
            style={{ background: `linear-gradient(135deg, color-mix(in oklch, ${tone} 16%, var(--surface-2)), var(--surface-2) 60%)` }}
        >
            <div className="grid-bg absolute inset-0 opacity-60" />
            <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
                <span className="label" style={{ color: tone }}>
                    {post.category}
                </span>
                <div className="flex flex-wrap items-end gap-x-3">
                    {symbols.map((s, i) => (
                        <span
                            key={s}
                            className={cn("num font-semibold leading-none tracking-tight", large ? "text-[56px] sm:text-[72px]" : "text-[34px]")}
                            style={{ color: i === 0 ? tone : "var(--faint-foreground)", opacity: i === 0 ? 1 : 0.55 }}
                        >
                            {s}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
