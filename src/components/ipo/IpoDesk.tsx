"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { DataState, LiveDot, RetryButton, SampleBadge } from "@/components/terminal/DataState";
import { DialogRoot, DialogContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { useIpoBoard } from "@/hooks/useMarket";
import { predictIPOGains } from "@/lib/ipoLogic";
import { fmtAgo, fmtDateIST, fmtPct } from "@/lib/format";
import type { IpoRecord, IpoStatus } from "@/lib/market/ipo";
import { cn } from "@/lib/utils";

const STATUS: { value: IpoStatus; label: string }[] = [
    { value: "open", label: "Open" },
    { value: "upcoming", label: "Upcoming" },
    { value: "listed", label: "Listed" },
    { value: "closed", label: "Closed" },
];

const d = (v?: string | null) => (v ? fmtDateIST(v) : "TBA");
const band = (i: IpoRecord) =>
    i.priceMax ? `₹${i.priceMin && i.priceMin !== i.priceMax ? `${i.priceMin}–` : ""}${i.priceMax}` : i.issuePrice ? `₹${i.issuePrice}` : "—";

function outlook(i: IpoRecord) {
    const price = i.priceMax ?? i.issuePrice ?? 0;
    if (!price) return null;
    return predictIPOGains({
        company_name: i.name,
        issue_price: price,
        listing_price_est: i.listingPrice ?? undefined,
        subscription: i.subscription ?? undefined,
        gmp: i.gmp ?? undefined,
        status: i.status,
        issue_size_cr: i.sizeCr ?? undefined,
        is_sme: i.sme,
    });
}

function Detail({ ipo, onClose }: { ipo: IpoRecord | null; onClose: () => void }) {
    const o = ipo ? outlook(ipo) : null;
    return (
        <DialogRoot open={!!ipo} onOpenChange={(v) => !v && onClose()}>
            {ipo && (
                <DialogContent title={ipo.name} description={`${ipo.sme ? "SME" : "Mainboard"} · ${ipo.status}`}>
                    <dl className="grid grid-cols-2 divide-x divide-y border-b text-[13px] sm:grid-cols-3 [&>div]:border-border">
                        {[
                            ["Price band", band(ipo)],
                            ["Lot size", ipo.lotSize ? `${ipo.lotSize} shares` : "—"],
                            ["Minimum bid", ipo.lotSize && ipo.priceMax ? `₹${(ipo.lotSize * ipo.priceMax).toLocaleString("en-IN")}` : "—"],
                            ["Opens", d(ipo.openDate)],
                            ["Closes", d(ipo.closeDate)],
                            ["Listing", d(ipo.listingDate)],
                            ["Subscribed", ipo.subscriptionTotal != null ? `${ipo.subscriptionTotal.toFixed(2)}×` : "—"],
                            ["GMP", ipo.gmp != null ? `₹${ipo.gmp}${ipo.gmpPct != null ? ` (${ipo.gmpPct}%)` : ""}` : "Not provided"],
                            ["Listing return", ipo.listingReturnPct != null ? fmtPct(ipo.listingReturnPct) : "—"],
                        ].map(([k, v]) => (
                            <div key={k} className="px-4 py-2.5">
                                <dt className="label">{k}</dt>
                                <dd className="num mt-0.5 font-medium">{v}</dd>
                            </div>
                        ))}
                    </dl>
                    {ipo.subscription && (
                        <div className="border-b px-4 py-3">
                            <div className="label mb-2">Subscription by category</div>
                            {(["qib", "nii", "retail"] as const).map((k) => {
                                const v = ipo.subscription![k] ?? 0;
                                return (
                                    <div key={k} className="mb-1.5 flex items-center gap-3 text-[13px]">
                                        <span className="w-14 uppercase text-muted-foreground">{k}</span>
                                        <div className="h-1.5 flex-1 rounded-full bg-surface-3">
                                            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (Math.log10(v + 1) / 2.5) * 100)}%` }} />
                                        </div>
                                        <span className="num w-14 text-right">{v.toFixed(2)}×</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {o && ipo.status !== "listed" && (
                        <div className="border-b px-4 py-3">
                            <div className="flex items-center justify-between">
                                <span className="label">Listing outlook (heuristic)</span>
                                <Badge tone={o.risk_level === "LOW" ? "up" : o.risk_level === "MODERATE" ? "warn" : "down"}>{o.risk_level.replace("_", " ").toLowerCase()} risk</Badge>
                            </div>
                            {o.sentiment === "AWAITING_DATA" ? (
                                <p className="mt-1 text-[13px] text-muted-foreground">Not enough data yet — needs subscription figures or a grey-market premium.</p>
                            ) : (
                                <p className="num mt-1 text-[15px] font-semibold">
                                    {fmtPct(o.gain_percent)} · est. ₹{o.est_listing_price} <span className="text-[11px] font-normal text-muted-foreground">{o.confidence}% confidence</span>
                                </p>
                            )}
                            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12px] text-muted-foreground">
                                {o.key_drivers.map((k) => (
                                    <li key={k}>{k}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {ipo.description && <p className="border-b px-4 py-3 text-[13px] text-muted-foreground">{ipo.description}</p>}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <p className="text-[11px] text-faint">Analysis only. Apply through your broker or bank (ASBA/UPI).</p>
                        {ipo.link && (
                            <a href={ipo.link} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary hover:underline">
                                Issue details <ExternalLink className="size-3.5" aria-hidden />
                            </a>
                        )}
                    </div>
                </DialogContent>
            )}
        </DialogRoot>
    );
}

export function IpoDesk() {
    const q = useIpoBoard();
    const [picked, setPicked] = useState<IpoStatus | null>(null);
    const [segment, setSegment] = useState<"all" | "main" | "sme">("all");
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState<IpoRecord | null>(null);
    const board = q.data;
    // Until the user picks a tab, show the first status that has issues (often nothing is open).
    const status: IpoStatus = picked ?? STATUS.find((s) => (board?.[s.value].length ?? 0) > 0)?.value ?? "open";
    const setStatus = setPicked;

    const rows = useMemo(() => {
        const list = board?.[status] ?? [];
        return list.filter(
            (i) => (segment === "all" || (segment === "sme" ? i.sme : !i.sme)) && (!query || i.name.toLowerCase().includes(query.toLowerCase())),
        );
    }, [board, status, segment, query]);

    return (
        <div className="space-y-4">
            <PageHeader
                kicker="Primary market"
                title="IPO desk"
                description="Mainboard and SME issues from Groww's IPO calendar: price bands, lots, dates, live subscription and listing returns. Fields the source does not publish are shown as “—”, never estimated."
                meta={
                    board &&
                    (board.source === "snapshot" ? (
                        <SampleBadge label="Stored snapshot" title={board.note} />
                    ) : (
                        <LiveDot state={board.source === "groww" ? "live" : "stale"} label={`${board.source === "supabase" ? "Supabase cache" : "Groww"} · ${fmtAgo(board.updatedAt)}`} />
                    ))
                }
            />

            {board?.note && <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[12px]">{board.note}</p>}

            <Panel
                title={
                    <Segmented
                        label="IPO status"
                        className="no-scrollbar max-w-full overflow-x-auto align-middle"
                        value={status}
                        options={STATUS.map((s) => ({ ...s, count: board?.[s.value].length }))}
                        onChange={setStatus}
                    />
                }
                actions={
                    <Segmented
                        label="Segment"
                        size="xs"
                        value={segment}
                        options={[
                            { value: "all", label: "All" },
                            { value: "main", label: "Main" },
                            { value: "sme", label: "SME" },
                        ]}
                        onChange={setSegment}
                    />
                }
            >
                <div className="border-b px-3 py-2">
                    <div className="relative sm:max-w-64">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search company"
                            aria-label="Search IPOs"
                            className="h-8 w-full rounded-sm border border-input bg-surface pl-8 pr-2 text-xs focus-visible:border-primary focus-visible:outline-none"
                        />
                    </div>
                </div>
                {q.isLoading ? (
                    <div className="space-y-2 p-3">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <Skeleton key={i} className="h-12 w-full" />
                        ))}
                    </div>
                ) : q.isError ? (
                    <DataState kind="error" title="IPO board failed to load" action={<RetryButton onClick={() => q.refetch()} />}>
                        {(q.error as Error).message}
                    </DataState>
                ) : rows.length === 0 ? (
                    <DataState title={`No ${status} issues${segment !== "all" ? ` in ${segment === "sme" ? "SME" : "mainboard"}` : ""}`}>Try another tab or segment.</DataState>
                ) : (
                    <ul className="divide-y">
                        {rows.map((i) => (
                            <li key={`${i.status}-${i.name}`}>
                                <button type="button" onClick={() => setSelected(i)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-2 sm:px-4">
                                    <AssetAvatar symbol={i.symbol || i.name} image={i.logoUrl} size={32} />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <span className="truncate text-[13px] font-semibold sm:text-[14px]">{i.name}</span>
                                            {i.sme && <Badge>SME</Badge>}
                                            {i.preApply && <Badge tone="accent">Pre-apply</Badge>}
                                        </div>
                                        <div className="num text-[11px] text-muted-foreground">
                                            {i.status === "upcoming"
                                                ? `Opens ${d(i.openDate)}`
                                                : i.status === "listed"
                                                  ? `Listed ${d(i.listingDate)}`
                                                  : `${d(i.openDate)} → ${d(i.closeDate)}`}
                                            {i.lotSize ? ` · lot ${i.lotSize}` : ""}
                                        </div>
                                    </div>
                                    <div className="hidden w-28 text-right sm:block">
                                        <div className="label">Price</div>
                                        <div className="num text-[13px]">{band(i)}</div>
                                    </div>
                                    <div className="w-24 text-right">
                                        <div className="label">{i.status === "listed" ? "Return" : "Subscribed"}</div>
                                        <div
                                            className={cn(
                                                "num text-[13px] font-medium",
                                                i.status === "listed" && i.listingReturnPct != null && (i.listingReturnPct >= 0 ? "text-up" : "text-down"),
                                            )}
                                        >
                                            {i.status === "listed"
                                                ? i.listingReturnPct != null
                                                    ? fmtPct(i.listingReturnPct)
                                                    : "—"
                                                : i.subscriptionTotal != null
                                                  ? `${i.subscriptionTotal.toFixed(2)}×`
                                                  : "—"}
                                        </div>
                                    </div>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
            <Detail ipo={selected} onClose={() => setSelected(null)} />
        </div>
    );
}
