import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
    { className, type = "text", ...props },
    ref,
) {
    return (
        <input
            ref={ref}
            type={type}
            className={cn(
                "h-9 w-full min-w-0 rounded-sm border border-input bg-surface px-3 text-sm text-foreground placeholder:text-faint",
                "transition-colors duration-150 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25",
                "aria-invalid:border-down disabled:opacity-60",
                className,
            )}
            {...props}
        />
    );
});

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
    return <label className={cn("text-[13px] font-medium text-foreground", className)} {...props} />;
}
