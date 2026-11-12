import type { Metadata } from "next";
import { WatchlistView } from "@/components/watchlist/WatchlistView";

export const metadata: Metadata = { title: "Watchlist", description: "Your starred NSE stocks and coins with live prices and charts." };

export default function WatchlistPage() {
    return <WatchlistView />;
}
