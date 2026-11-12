/**
 * Guest mode lets people use the analysis pages (markets, charts, signals, IPOs, funds,
 * AI picks) without an account. Watchlists are kept in the browser and signals are not
 * saved. Account pages (settings, billing, admin) still need a sign-in.
 * Disable with NEXT_PUBLIC_GUEST_MODE=off.
 */
export const GUEST_COOKIE = "st_guest";

export function guestModeEnabled(): boolean {
    return (process.env.NEXT_PUBLIC_GUEST_MODE || "on").toLowerCase() !== "off";
}

export function enterGuestMode() {
    document.cookie = `${GUEST_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
}

export function leaveGuestMode() {
    document.cookie = `${GUEST_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

export function isGuestCookieSet(): boolean {
    if (typeof document === "undefined") return false;
    return document.cookie.split("; ").some((c) => c === `${GUEST_COOKIE}=1`);
}
