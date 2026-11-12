import type { Metadata } from "next";
import { Overview } from "@/components/overview/Overview";

export const metadata: Metadata = {
    title: "Overview",
    description: "NIFTY, SENSEX and crypto benchmarks, NSE breadth and movers, your watchlist and latest signals.",
};

export default function DashboardPage() {
    return <Overview />;
}
