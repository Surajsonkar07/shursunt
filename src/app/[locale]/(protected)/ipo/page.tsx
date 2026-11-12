import type { Metadata } from "next";
import { IpoDesk } from "@/components/ipo/IpoDesk";

export const metadata: Metadata = { title: "IPO desk", description: "Open, upcoming and recently listed Indian IPOs with subscription and listing returns." };

export default function IpoPage() {
    return <IpoDesk />;
}
