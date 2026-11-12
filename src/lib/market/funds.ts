import "server-only";

/** Mutual fund data from mfapi.in — a free mirror of AMFI's daily NAV file. No API key. */
const BASE = "https://api.mfapi.in/mf";

export interface FundHit {
    code: number;
    name: string;
}

export interface FundDetail {
    code: number;
    name: string;
    house: string;
    category: string;
    type: string;
    nav: number;
    navDate: string;
    returns: { m1: number | null; m6: number | null; y1: number | null; y3: number | null; y5: number | null };
    /** Annualised volatility of daily NAV changes over the last year, % */
    volatility1y: number | null;
    /** Largest peak-to-trough fall over the last 3 years, % (negative) */
    maxDrawdown3y: number | null;
    /** ~2 years of NAV, oldest first, weekly sampled */
    series: { t: string; v: number }[];
}

async function get<T>(url: string, revalidate: number): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 9000);
    try {
        const res = await fetch(url, { signal: ctrl.signal, next: { revalidate } });
        if (!res.ok) throw new Error(`mfapi.in ${res.status}`);
        return (await res.json()) as T;
    } finally {
        clearTimeout(t);
    }
}

export async function searchFunds(q: string): Promise<FundHit[]> {
    const rows = await get<{ schemeCode: number; schemeName: string }[]>(`${BASE}/search?q=${encodeURIComponent(q)}`, 3600);
    return rows.slice(0, 60).map((r) => ({ code: r.schemeCode, name: r.schemeName }));
}

const parse = (d: string) => {
    const [dd, mm, yyyy] = d.split("-").map(Number);
    return new Date(Date.UTC(yyyy, mm - 1, dd));
};

export async function getFund(code: number): Promise<FundDetail> {
    const raw = await get<{ meta: Record<string, string | number | null>; data: { date: string; nav: string }[] }>(`${BASE}/${code}`, 3600 * 6);
    const pts = raw.data
        .map((r) => ({ d: parse(r.date), v: Number(r.nav) }))
        .filter((p) => Number.isFinite(p.v) && p.v > 0)
        .sort((a, b) => a.d.getTime() - b.d.getTime());
    if (!pts.length) throw new Error("No NAV history");
    const last = pts[pts.length - 1];
    const navAt = (daysBack: number) => {
        const target = last.d.getTime() - daysBack * 86400_000;
        for (let i = pts.length - 1; i >= 0; i--) if (pts[i].d.getTime() <= target) return pts[i].v;
        return null;
    };
    const ret = (days: number, years?: number) => {
        const past = navAt(days);
        if (!past) return null;
        const total = last.v / past;
        return years && years > 1 ? (Math.pow(total, 1 / years) - 1) * 100 : (total - 1) * 100;
    };

    const yearAgo = last.d.getTime() - 365 * 86400_000;
    const lastYear = pts.filter((p) => p.d.getTime() >= yearAgo);
    const daily = lastYear.slice(1).map((p, i) => Math.log(p.v / lastYear[i].v));
    const mean = daily.reduce((s, x) => s + x, 0) / (daily.length || 1);
    const sd = Math.sqrt(daily.reduce((s, x) => s + (x - mean) ** 2, 0) / (daily.length || 1));

    const threeAgo = last.d.getTime() - 3 * 365 * 86400_000;
    let peak = 0;
    let mdd = 0;
    for (const p of pts) {
        if (p.d.getTime() < threeAgo) continue;
        peak = Math.max(peak, p.v);
        mdd = Math.min(mdd, (p.v / peak - 1) * 100);
    }

    const twoAgo = last.d.getTime() - 2 * 365 * 86400_000;
    const series = pts.filter((p, i) => p.d.getTime() >= twoAgo && (i % 5 === 0 || i === pts.length - 1)).map((p) => ({ t: p.d.toISOString().slice(0, 10), v: p.v }));

    return {
        code,
        name: String(raw.meta.scheme_name ?? code),
        house: String(raw.meta.fund_house ?? ""),
        category: String(raw.meta.scheme_category ?? ""),
        type: String(raw.meta.scheme_type ?? ""),
        nav: last.v,
        navDate: last.d.toISOString().slice(0, 10),
        returns: { m1: ret(30), m6: ret(182), y1: ret(365), y3: ret(365 * 3, 3), y5: ret(365 * 5, 5) },
        volatility1y: daily.length > 20 ? sd * Math.sqrt(252) * 100 : null,
        maxDrawdown3y: pts.length > 20 ? mdd : null,
        series,
    };
}
