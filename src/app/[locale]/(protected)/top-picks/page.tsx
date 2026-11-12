import type { Metadata } from "next";
import { PicksBoard } from "@/components/picks/PicksBoard";

export const metadata: Metadata = { title: "AI picks", description: "A research shortlist of NSE stocks, crypto and IPOs written from live market data." };

export default function TopPicksPage() {
    return <PicksBoard />;
}
