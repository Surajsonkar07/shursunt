"use client";

import * as React from "react";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetClose = D.Close;
export const DialogRoot = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const overlay = "fixed inset-0 z-50 bg-black/45";

export function SheetContent({
    side = "right",
    className,
    children,
    title,
    description,
    ...props
}: React.ComponentProps<typeof D.Content> & { side?: "right" | "left" | "bottom"; title: string; description?: string }) {
    return (
        <D.Portal>
            <D.Overlay className={cn(overlay, "sheet-overlay")} />
            <D.Content
                className={cn(
                    "sheet-content fixed z-50 flex flex-col bg-surface shadow-float outline-none",
                    side === "right" && "inset-y-0 right-0 w-[min(88vw,380px)] border-l",
                    side === "left" && "inset-y-0 left-0 w-[min(88vw,320px)] border-r",
                    side === "bottom" && "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-lg border-t safe-bottom",
                    className,
                )}
                data-side={side}
                {...props}
            >
                <div className="flex items-center justify-between border-b px-4 py-3">
                    <div>
                        <D.Title className="font-display text-base font-semibold">{title}</D.Title>
                        {description ? (
                            <D.Description className="text-xs text-muted-foreground">{description}</D.Description>
                        ) : (
                            <D.Description className="sr-only">{title}</D.Description>
                        )}
                    </div>
                    <D.Close className="grid size-9 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground" aria-label="Close">
                        <X className="size-4" />
                    </D.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            </D.Content>
        </D.Portal>
    );
}

export function DialogContent({
    className,
    children,
    title,
    description,
    ...props
}: React.ComponentProps<typeof D.Content> & { title: string; description?: string }) {
    return (
        <D.Portal>
            <D.Overlay className={cn(overlay, "sheet-overlay")} />
            <D.Content
                className={cn(
                    "dialog-content fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border bg-surface shadow-float outline-none",
                    className,
                )}
                {...props}
            >
                <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
                    <div className="min-w-0">
                        <D.Title className="font-display text-lg font-semibold">{title}</D.Title>
                        {description ? (
                            <D.Description className="mt-0.5 text-[13px] text-muted-foreground">{description}</D.Description>
                        ) : (
                            <D.Description className="sr-only">{title}</D.Description>
                        )}
                    </div>
                    <D.Close className="grid size-9 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground" aria-label="Close">
                        <X className="size-4" />
                    </D.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
            </D.Content>
        </D.Portal>
    );
}
