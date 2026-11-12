"use client";

import Link from "next/link";
import "@/app/globals.css";

// Replaces the root layout when it crashes, so it renders its own <html>/<body>.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    return (
        <html lang="en">
            <body>
                <main className="grid min-h-dvh place-items-center p-6">
                    <div className="panel w-full max-w-md p-6" role="alert">
                        <p className="label text-down">Application error</p>
                        <h1 className="mt-2 text-xl font-bold">ShursunT could not start this page</h1>
                        <p className="mt-1 text-[13px] text-muted-foreground">Reload to try again. If it keeps happening, a data source or configuration value is probably missing.</p>
                        {error.digest && <p className="num mt-2 text-[11px] text-faint">ref {error.digest}</p>}
                        <div className="mt-5 flex gap-2">
                            <button type="button" onClick={reset} className="h-9 rounded-sm bg-primary px-4 text-sm font-medium text-primary-foreground">
                                Try again
                            </button>
                            <Link href="/" className="inline-flex h-9 items-center rounded-sm border px-4 text-sm font-medium">
                                Home
                            </Link>
                        </div>
                    </div>
                </main>
            </body>
        </html>
    );
}
