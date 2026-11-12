"use client";

import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { guestModeEnabled } from "@/lib/guest";

/** "Open the terminal": signed-in users go straight in; others enter guest mode first. */
export function GuestCta({ label = "Open the terminal" }: { label?: string }) {
    const router = useRouter();
    const { user, startGuest } = useAuth();
    return (
        <Button
            size="lg"
            variant="primary"
            onClick={() => {
                if (!user && guestModeEnabled()) startGuest();
                router.push(user || guestModeEnabled() ? "/dashboard" : "/login");
            }}
        >
            {label} <ArrowRight aria-hidden />
        </Button>
    );
}
