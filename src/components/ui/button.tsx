import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    {
        variants: {
            variant: {
                primary: "bg-primary text-primary-foreground hover:bg-primary/90",
                secondary: "border border-border bg-surface text-foreground hover:border-border-strong hover:bg-surface-2",
                ghost: "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                outline: "border border-border-strong text-foreground hover:bg-surface-2",
                up: "bg-up text-background hover:bg-up/90",
                down: "bg-down text-background hover:bg-down/90",
                link: "h-auto px-0 text-primary underline-offset-4 hover:underline",
            },
            size: {
                xs: "h-7 px-2 text-xs",
                sm: "h-8 px-3 text-[13px]",
                md: "h-9 px-3.5 text-sm",
                lg: "h-11 px-5 text-[15px]",
                icon: "size-9",
                "icon-sm": "size-8",
            },
        },
        defaultVariants: { variant: "secondary", size: "md" },
    },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
    asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { className, variant, size, asChild = false, ...props },
    ref,
) {
    const Comp = asChild ? Slot.Root : "button";
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});

export { buttonVariants };
