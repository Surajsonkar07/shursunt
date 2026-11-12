import type { Metadata } from "next";
import { FundExplorer } from "@/components/funds/FundExplorer";

export const metadata: Metadata = { title: "Mutual funds", description: "Search AMFI schemes and compare returns, volatility and drawdown from official NAV history." };

export default function MutualFundsPage() {
    return <FundExplorer />;
}
