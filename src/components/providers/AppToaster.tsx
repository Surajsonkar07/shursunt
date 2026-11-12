"use client";

import { Toaster } from "sonner";
import { useTheme } from "next-themes";

export function AppToaster() {
    const { resolvedTheme } = useTheme();
    return (
        <Toaster
            theme={(resolvedTheme as "light" | "dark") ?? "system"}
            position="bottom-right"
            closeButton
            offset={{ bottom: 24 }}
            mobileOffset={{ bottom: 80 }}
            toastOptions={{
                classNames: {
                    toast: "!rounded-md !border !border-border !bg-surface !text-foreground !shadow-float !font-sans",
                    description: "!text-muted-foreground",
                },
            }}
        />
    );
}
