import "server-only";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { GROWW_LIVE_IPOS, type NormalizedIPO } from "@/lib/data/ipoDataService";

export type IpoStatus = "open" | "upcoming" | "listed" | "closed";

export interface IpoRecord {
    name: string;
    symbol?: string;
    sme: boolean;
    status: IpoStatus;
    priceMin?: number | null;
    priceMax?: number | null;
    lotSize?: number | null;
    openDate?: string | null;
    closeDate?: string | null;
    allotmentDate?: string | null;
    listingDate?: string | null;
    subscriptionTotal?: number | null;
    subscription?: { qib: number; nii: number; retail: number; total: number } | null;
    preApply?: boolean;
    issuePrice?: number | null;
    listingPrice?: number | null;
    listingReturnPct?: number | null;
    gmp?: number | null;
    gmpPct?: number | null;
    sizeCr?: number | null;
    description?: string | null;
    logoUrl?: string | null;
    link?: string | null;
}

export interface IpoBoard {
    source: "groww" | "groww-cached" | "supabase" | "snapshot";
    updatedAt: string;
    note?: string;
    open: IpoRecord[];
    upcoming: IpoRecord[];
    listed: IpoRecord[];
    closed: IpoRecord[];
}

const iso = (v?: number | string | null) => {
    if (v == null || v === "" || v === "TBA") return null;
    const d = new Date(v);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromGroww(pageProps: any): Omit<IpoBoard, "source" | "updatedAt"> {
    const board: Omit<IpoBoard, "source" | "updatedAt"> = { open: [], upcoming: [], listed: [], closed: [] };
    for (const item of pageProps.openDataList ?? []) {
        const cat = (item.categories ?? []).find((c: any) => c.category === "IND") ?? item.categories?.[0] ?? {};
        board.open.push({
            name: item.companyName,
            symbol: item.symbol,
            sme: Boolean(item.isSme),
            status: "open",
            priceMin: cat.minPrice ?? null,
            priceMax: cat.maxPrice ?? cat.minPrice ?? null,
            lotSize: cat.lotSize ?? cat.minBidQuantity ?? null,
            openDate: iso(item.bidStartTimestamp),
            closeDate: iso(item.bidEndTimestamp),
            subscriptionTotal: typeof item.overallSubscription === "number" ? item.overallSubscription : null,
            preApply: Boolean(item.isPreApply),
            logoUrl: item.logoUrl ?? null,
            link: item.searchId ? `https://groww.in/ipo/${item.searchId}` : "https://groww.in/ipo",
        });
    }
    for (const item of pageProps.upcomingDataList ?? []) {
        board.upcoming.push({
            name: item.companyName,
            symbol: item.symbol,
            sme: Boolean(item.isSme),
            status: "upcoming",
            openDate: iso(item.bidStartTimestamp),
            logoUrl: item.logoUrl ?? null,
            link: item.documentUrl || (item.searchId ? `https://groww.in/ipo/${item.searchId}` : "https://groww.in/ipo"),
        });
    }
    for (const item of pageProps.closedDataList ?? []) {
        const listed = Boolean(item.isListed);
        const rec: IpoRecord = {
            name: item.companyName,
            symbol: item.symbol,
            sme: Boolean(item.isSme),
            status: listed ? "listed" : "closed",
            issuePrice: item.issuePrice ?? null,
            priceMax: item.issuePrice ?? null,
            listingPrice: item.listingPrice ?? null,
            listingReturnPct: typeof item.listingReturn === "number" ? item.listingReturn : null,
            listingDate: iso(item.listingTimestamp),
            openDate: iso(item.openingDate),
            closeDate: iso(item.closingDate),
            allotmentDate: iso(item.allotmentDate),
            subscriptionTotal: typeof item.overallSubscription === "number" ? item.overallSubscription : null,
            logoUrl: item.logoUrl ?? null,
            link: item.rtaLink || (item.searchId ? `https://groww.in/ipo/${item.searchId}` : "https://groww.in/ipo"),
        };
        (listed ? board.listed : board.closed).push(rec);
    }
    return board;
}

function fromNormalized(list: NormalizedIPO[] | any[]): Omit<IpoBoard, "source" | "updatedAt"> {
    const board: Omit<IpoBoard, "source" | "updatedAt"> = { open: [], upcoming: [], listed: [], closed: [] };
    for (const i of list) {
        const status: IpoStatus = i.status === "open" || i.status === "active" ? "open" : i.status;
        if (!board[status]) continue;
        board[status].push({
            name: i.name,
            symbol: i.symbol,
            sme: i.type === "sme",
            status,
            priceMin: i.issue_price_min ?? null,
            priceMax: i.issue_price_max ?? null,
            lotSize: i.lot_size ?? i.financials?.lot_size ?? null,
            openDate: iso(i.open_date),
            closeDate: iso(i.close_date),
            allotmentDate: iso(i.allotment_date),
            listingDate: iso(i.listing_date),
            subscriptionTotal: i.subscription?.total ?? i.total_subscription ?? null,
            subscription: i.subscription ?? (i.qib_multiple != null ? { qib: i.qib_multiple, nii: i.nii_multiple, retail: i.retail_multiple, total: i.total_subscription } : null),
            listingPrice: i.listing_price ?? null,
            issuePrice: i.issue_price_max ?? null,
            gmp: i.gmp_current ?? null,
            gmpPct: i.gmp_percent ?? null,
            sizeCr: i.issue_size_cr ?? null,
            description: i.description ?? null,
            logoUrl: i.logo_url ?? null,
            link: i.rhp_url ?? null,
        });
    }
    return board;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

let memo: { board: IpoBoard; at: number } | null = null;
const TTL = 5 * 60 * 1000;

export async function getIpoBoard(): Promise<IpoBoard> {
    if (memo && Date.now() - memo.at < TTL) return memo.board;

    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 7000);
        const res = await fetch("https://groww.in/ipo", {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                Accept: "text/html",
            },
            signal: ctrl.signal,
            next: { revalidate: 300 },
        });
        clearTimeout(t);
        if (res.ok) {
            const html = await res.text();
            const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
            const props = m ? JSON.parse(m[1])?.props?.pageProps : null;
            if (props && (props.openDataList || props.upcomingDataList || props.closedDataList)) {
                const board: IpoBoard = { source: "groww", updatedAt: new Date().toISOString(), ...fromGroww(props) };
                memo = { board, at: Date.now() };
                return board;
            }
        }
    } catch {
        /* fall through */
    }

    if (memo) return { ...memo.board, source: "groww-cached", note: "Groww unreachable — showing the last fetched board." };

    if (isSupabaseConfigured) {
        try {
            const { data, error } = await supabase.from("ipos").select("*").order("listing_date", { ascending: false }).limit(200);
            if (!error && data?.length) {
                return { source: "supabase", updatedAt: data[0]?.updated_at ?? new Date().toISOString(), note: "Groww unreachable — showing the last synced board from Supabase.", ...fromNormalized(data) };
            }
        } catch {
            /* fall through */
        }
    }

    return {
        source: "snapshot",
        updatedAt: "2026-09-07T00:00:00.000Z",
        note: "Live IPO sources are unreachable. This is a stored snapshot of the Groww board from September 2026 — dates and GMP are not current.",
        ...fromNormalized(GROWW_LIVE_IPOS),
    };
}
