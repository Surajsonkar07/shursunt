"use client";

import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { LogIn, LogOut, Settings, CreditCard, UserRound, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";

const item =
    "flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-2 text-[13px] outline-none data-[highlighted]:bg-surface-2";

export function AccountMenu() {
    const { user, profile, isGuest, isAdmin, signOut, configured, loading } = useAuth();

    if (loading) return <span className="skeleton size-8 rounded-full" aria-hidden />;

    if (!user) {
        return configured ? (
            <Button asChild size="sm" variant={isGuest ? "primary" : "secondary"}>
                <Link href="/login" prefetch={false} aria-label="Sign in">
                    <LogIn aria-hidden />
                    <span className="hidden sm:inline">Sign in</span>
                </Link>
            </Button>
        ) : null;
    }

    const name = profile?.full_name || profile?.username || user.email?.split("@")[0] || "Account";
    const initials = name
        .split(/[\s._-]+/)
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger
                className="grid size-8 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary hover:ring-2 hover:ring-primary/30"
                aria-label={`Account menu for ${name}`}
            >
                {initials || <UserRound className="size-4" />}
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-56 rounded-md border bg-surface p-1 shadow-float">
                    <div className="px-2 py-2">
                        <div className="truncate text-[13px] font-semibold">{name}</div>
                        <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
                    </div>
                    <DropdownMenu.Separator className="my-1 h-px bg-border" />
                    <DropdownMenu.Item asChild className={item}>
                        <Link href="/settings">
                            <Settings className="size-4 text-muted-foreground" /> Settings
                        </Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Item asChild className={item}>
                        <Link href="/billing">
                            <CreditCard className="size-4 text-muted-foreground" /> Plans
                        </Link>
                    </DropdownMenu.Item>
                    {isAdmin && (
                        <DropdownMenu.Item asChild className={item}>
                            <Link href="/admin">
                                <ShieldCheck className="size-4 text-muted-foreground" /> Admin
                            </Link>
                        </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Separator className="my-1 h-px bg-border" />
                    <DropdownMenu.Item className={item} onSelect={() => void signOut()}>
                        <LogOut className="size-4 text-muted-foreground" /> Sign out
                    </DropdownMenu.Item>
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}
