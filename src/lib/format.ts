import type { AssetType } from "@/lib/market/types";

/** Price with the right currency and a precision that suits its size (BTC vs SHIB). */
export function fmtPrice(value: number | null | undefined, type: AssetType = "stock", opts: { compact?: boolean } = {}): string {
    if (value == null || !Number.isFinite(value)) return "—";
    const symbol = type === "stock" ? "₹" : "$";
    const locale = type === "stock" ? "en-IN" : "en-US";
    const abs = Math.abs(value);
    if (opts.compact && abs >= 1e5) return `${symbol}${fmtCompact(value, type)}`;
    const digits = abs >= 1000 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : abs > 0 ? 8 : 2;
    return `${symbol}${value.toLocaleString(locale, { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })}`;
}

/** 1.2T / 3.4B for USD, 12.3L Cr style for INR market caps. */
export function fmtCompact(value: number | null | undefined, type: AssetType = "crypto"): string {
    if (value == null || !Number.isFinite(value) || value === 0) return "—";
    const abs = Math.abs(value);
    if (type === "stock") {
        const cr = value / 1e7;
        if (Math.abs(cr) >= 1e5) return `${(cr / 1e5).toFixed(2)}L Cr`;
        if (Math.abs(cr) >= 1) return `${cr.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;
        return value.toLocaleString("en-IN");
    }
    if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
    return value.toFixed(0);
}

export function fmtPct(value: number | null | undefined, digits = 2): string {
    if (value == null || !Number.isFinite(value)) return "—";
    return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function fmtNumber(value: number | null | undefined, digits = 2): string {
    if (value == null || !Number.isFinite(value)) return "—";
    return value.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtAgo(iso: string | number | Date | null | undefined): string {
    if (!iso) return "—";
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return "—";
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return "just now";
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
}

/** "14:32 IST" computed by hand, so server and browser render identical text (no ICU differences). */
export function fmtClockIST(d: Date | string | number): string {
    const t = new Date(d).getTime();
    if (!Number.isFinite(t)) return "—";
    const ist = new Date(t + 330 * 60_000);
    return `${String(ist.getUTCHours()).padStart(2, "0")}:${String(ist.getUTCMinutes()).padStart(2, "0")} IST`;
}

export function fmtTimeIST(d: Date | string | number): string {
    return new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function fmtDateIST(d: Date | string | number): string {
    return new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
}

/** NSE cash session: Mon–Fri 09:15–15:30 IST (holidays not modelled). */
export function nseSession(now = new Date()): { open: boolean; label: string } {
    const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
    const day = ist.getDay();
    const mins = ist.getHours() * 60 + ist.getMinutes();
    const weekday = day >= 1 && day <= 5;
    if (weekday && mins >= 555 && mins < 930) return { open: true, label: "NSE open" };
    if (weekday && mins >= 540 && mins < 555) return { open: false, label: "Pre-open" };
    return { open: false, label: "NSE closed" };
}

export function changeTone(v: number | null | undefined): "up" | "down" | "flat" {
    if (v == null || !Number.isFinite(v) || v === 0) return "flat";
    return v > 0 ? "up" : "down";
}
