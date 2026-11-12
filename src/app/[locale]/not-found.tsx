import Link from "next/link";
import { Wordmark } from "@/components/shell/Logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
    return (
        <main className="grid-bg grid min-h-dvh place-items-center p-6">
            <div className="panel w-full max-w-md p-6">
                <Wordmark />
                <p className="num mt-6 text-[56px] font-semibold leading-none text-faint">404</p>
                <h1 className="mt-2 text-2xl font-bold">No such page</h1>
                <p className="mt-1 text-[14px] text-muted-foreground">The address may be mistyped, or the instrument or note has moved. Search for it from the terminal.</p>
                <div className="mt-5 flex gap-2">
                    <Button asChild variant="primary" size="sm">
                        <Link href="/dashboard">Open terminal</Link>
                    </Button>
                    <Button asChild size="sm">
                        <Link href="/">Home</Link>
                    </Button>
                </div>
            </div>
        </main>
    );
}
