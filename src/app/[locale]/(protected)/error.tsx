"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function TerminalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error(error);
    }, [error]);
    return (
        <div className="grid min-h-[60dvh] place-items-center">
            <div className="panel w-full max-w-md p-6" role="alert">
                <div className="flex items-center gap-2 text-down">
                    <AlertTriangle className="size-5" aria-hidden />
                    <span className="label text-down">Page error</span>
                </div>
                <h1 className="mt-2 text-xl font-bold">This view failed to load</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">
                    Usually a data source timed out. Your watchlist and saved signals are safe. Try again, or open another page.
                </p>
                {error.digest && <p className="num mt-2 text-[11px] text-faint">ref {error.digest}</p>}
                <div className="mt-5 flex gap-2">
                    <Button variant="primary" size="sm" onClick={reset}>
                        <RotateCw aria-hidden /> Try again
                    </Button>
                    <Button asChild size="sm">
                        <Link href="/dashboard">Overview</Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
