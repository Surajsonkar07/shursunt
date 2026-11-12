import type { Metadata } from "next";
import { SignalsWorkspace } from "@/components/signals/SignalsWorkspace";

export const metadata: Metadata = {
    title: "Signals",
    description: "Run the eight-model confluence engine on any NSE stock or crypto pair and review your signal log.",
};

export default async function SignalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
    const sp = await searchParams;
    const type = sp.type === "crypto" ? "crypto" : "stock";
    return <SignalsWorkspace initialType={type} predict={sp.predict} timeframe={sp.timeframe} />;
}
