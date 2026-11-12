"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

const LINKS = [
    { href: "/market", label: "Markets" },
    { href: "/expert", label: "Trader desk" },
    { href: "/predictions", label: "Signals" },
    { href: "/ipo", label: "IPOs" },
    { href: "/mutual-funds", label: "Funds" },
    { href: "/blog", label: "Journal" },
    { href: "/login", label: "Sign in" },
];

export function SiteMobileMenu() {
    const [open, setOpen] = useState(false);
    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger className="grid size-10 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2 md:hidden" aria-label="Open menu">
                <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="right" title="Menu">
                <ul className="p-2">
                    {LINKS.map((l) => (
                        <li key={l.href}>
                            <Link href={l.href} onClick={() => setOpen(false)} className="flex h-12 items-center rounded-sm px-3 text-[15px] hover:bg-surface-2">
                                {l.label}
                            </Link>
                        </li>
                    ))}
                </ul>
            </SheetContent>
        </Sheet>
    );
}
