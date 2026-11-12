import {
    LayoutGrid,
    Sparkles,
    CandlestickChart,
    Landmark,
    Bitcoin,
    Star,
    Rocket,
    PieChart,
    Activity,
    Crosshair,
    CreditCard,
    Settings,
    ShieldCheck,
    type LucideIcon,
} from "lucide-react";

export interface NavItem {
    key: string; // Navigation.* translation key
    fallback: string;
    href: string;
    icon: LucideIcon;
    group: "analysis" | "markets" | "account";
    signedInOnly?: boolean;
    adminOnly?: boolean;
}

export const NAV: NavItem[] = [
    { key: "dashboard", fallback: "Overview", href: "/dashboard", icon: LayoutGrid, group: "analysis" },
    { key: "expert", fallback: "Trader desk", href: "/expert", icon: Crosshair, group: "analysis" },
    { key: "predictions", fallback: "Signals", href: "/predictions", icon: Activity, group: "analysis" },
    { key: "aiAdvisor", fallback: "AI picks", href: "/top-picks", icon: Sparkles, group: "analysis" },
    { key: "watchlist", fallback: "Watchlist", href: "/watchlist", icon: Star, group: "analysis" },
    { key: "market", fallback: "Screener", href: "/market", icon: CandlestickChart, group: "markets" },
    { key: "stocks", fallback: "NSE stocks", href: "/stocks", icon: Landmark, group: "markets" },
    { key: "crypto", fallback: "Crypto", href: "/crypto", icon: Bitcoin, group: "markets" },
    { key: "ipo", fallback: "IPOs", href: "/ipo", icon: Rocket, group: "markets" },
    { key: "mutualFunds", fallback: "Mutual funds", href: "/mutual-funds", icon: PieChart, group: "markets" },
    { key: "billing", fallback: "Plans", href: "/billing", icon: CreditCard, group: "account" },
    { key: "settings", fallback: "Settings", href: "/settings", icon: Settings, group: "account", signedInOnly: true },
    { key: "admin", fallback: "Admin", href: "/admin", icon: ShieldCheck, group: "account", signedInOnly: true, adminOnly: true },
];

/** Bottom tab bar on phones: four primary destinations + "More". */
export const MOBILE_TABS = ["/dashboard", "/market", "/expert", "/watchlist"];

export const GROUP_LABEL: Record<NavItem["group"], string> = {
    analysis: "Analysis",
    markets: "Markets",
    account: "Account",
};
