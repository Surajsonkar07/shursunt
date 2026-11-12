import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
    "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-px text-[11px] font-medium leading-4",
    {
        variants: {
            tone: {
                neutral: "border-border bg-surface-2 text-muted-foreground",
                primary: "border-transparent bg-primary-soft text-primary",
                accent: "border-transparent bg-accent-soft text-accent",
                up: "border-transparent bg-up-soft text-up",
                down: "border-transparent bg-down-soft text-down",
                warn: "border-transparent bg-warn-soft text-warn",
                outline: "border-border-strong text-foreground",
            },
            mono: { true: "num tracking-tight", false: "" },
        },
        defaultVariants: { tone: "neutral", mono: false },
    },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, mono, ...props }: BadgeProps) {
    return <span className={cn(badgeVariants({ tone, mono }), className)} {...props} />;
}
