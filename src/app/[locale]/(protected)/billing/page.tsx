import type { Metadata } from "next";
import { PlansView } from "@/components/account/PlansView";

export const metadata: Metadata = { title: "Plans", robots: { index: false } };

export default function Page() {
    return <PlansView />;
}
