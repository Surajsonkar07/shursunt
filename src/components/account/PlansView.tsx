"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { PageHeader } from "@/components/terminal/Panel";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const CONTACT = process.env.NEXT_PUBLIC_SALES_EMAIL || "desk@shursunt.com";

const TIERS = [
    {
        id: "community",
        name: "Community",
        monthly: "₹0",
        yearly: "₹0",
        note: "Free forever",
        lead: "Everything you need to follow the market and test ideas.",
        features: ["Live NIFTY 50 and top-100 crypto prices", "Candlestick charts on every instrument", "Signals with model votes and levels", "IPO desk and mutual fund explorer", "Watchlist synced to your account"],
        current: true,
    },
    {
        id: "pro",
        name: "Pro",
        monthly: "₹2,499",
        yearly: "₹24,990",
        note: "per seat",
        lead: "For people who run analysis every day.",
        features: ["Higher signal and AI-pick refresh limits", "Python engine runs (LSTM + XGBoost + OpenCV)", "Full signal history with outcomes", "Priority support"],
        featured: true,
    },
    {
        id: "desk",
        name: "Desk",
        monthly: "Custom",
        yearly: "Custom",
        note: "teams",
        lead: "Shared watchlists and self-hosted engine for research teams.",
        features: ["Everything in Pro", "Shared workspaces", "Self-hosted Python engine", "Custom data sources"],
    },
] as const;

export function PlansView() {
    const [cycle, setCycle] = useState<"monthly" | "yearly">("yearly");
    return (
        <div className="space-y-6">
            <PageHeader
                kicker="Account"
                title="Plans"
                description="ShursunT is analysis software: it never connects to a broker, places orders or holds money. Paid plans raise usage limits."
                actions={
                    <Segmented
                        label="Billing cycle"
                        value={cycle}
                        options={[
                            { value: "monthly", label: "Monthly" },
                            { value: "yearly", label: "Yearly · 2 months free" },
                        ]}
                        onChange={setCycle}
                    />
                }
            />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {TIERS.map((t) => (
                    <section key={t.id} aria-labelledby={`tier-${t.id}`} className={cn("panel flex flex-col p-5", "featured" in t && t.featured && "border-primary ring-1 ring-primary/40")}>
                        <div className="flex items-center justify-between">
                            <h2 id={`tier-${t.id}`} className="text-xl font-bold">
                                {t.name}
                            </h2>
                            {"current" in t && t.current && <Badge tone="up">Current plan</Badge>}
                            {"featured" in t && t.featured && <Badge tone="primary">Most used</Badge>}
                        </div>
                        <p className="mt-1 text-[13px] text-muted-foreground">{t.lead}</p>
                        <p className="mt-4">
                            <span className="num text-3xl font-semibold">{cycle === "yearly" ? t.yearly : t.monthly}</span>
                            <span className="ml-1.5 text-[12px] text-muted-foreground">
                                {t.monthly.startsWith("₹") && t.monthly !== "₹0" ? (cycle === "yearly" ? "/ year" : "/ month") : ""} {t.note}
                            </span>
                        </p>
                        <ul className="mt-4 flex-1 space-y-2 text-[13px]">
                            {t.features.map((f) => (
                                <li key={f} className="flex gap-2">
                                    <Check className="mt-0.5 size-4 shrink-0 text-up" aria-hidden />
                                    {f}
                                </li>
                            ))}
                        </ul>
                        <div className="mt-5">
                            {"current" in t && t.current ? (
                                <Button className="w-full" disabled>
                                    You are on this plan
                                </Button>
                            ) : (
                                <Button asChild className="w-full" variant={"featured" in t && t.featured ? "primary" : "secondary"}>
                                    <a href={`mailto:${CONTACT}?subject=${encodeURIComponent(`ShursunT ${t.name} plan`)}`}>Contact us to upgrade</a>
                                </Button>
                            )}
                        </div>
                    </section>
                ))}
            </div>
            <p className="text-[12px] text-muted-foreground">Online checkout is not connected yet; upgrades are handled by email. Prices include GST.</p>
        </div>
    );
}
