import { Skeleton } from "@/components/ui/skeleton";

/** Route-level loading state shaped like a terminal page: header, stat strip, chart + side panel, table. */
export function PageSkeleton({ variant = "dashboard" }: { variant?: "dashboard" | "table" | "detail" | "cards" }) {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading">
            <div className="space-y-2 pb-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-7 w-56" />
                <Skeleton className="h-3 w-full max-w-lg" />
            </div>
            {variant !== "cards" && (
                <div className="panel grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-5">
                    {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="space-y-2 p-3">
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-5 w-24" />
                        </div>
                    ))}
                </div>
            )}
            {(variant === "dashboard" || variant === "detail") && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <Skeleton className="h-[380px] lg:col-span-8" />
                    <Skeleton className="h-[380px] lg:col-span-4" />
                </div>
            )}
            {variant === "cards" ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-60" />
                    ))}
                </div>
            ) : (
                <div className="panel space-y-px p-2">
                    {Array.from({ length: variant === "table" ? 12 : 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                    ))}
                </div>
            )}
        </div>
    );
}
