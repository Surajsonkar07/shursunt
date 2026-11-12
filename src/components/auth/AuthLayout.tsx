import Link from "next/link";
import { Wordmark } from "@/components/shell/Logo";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { AuthMarketPanel } from "./AuthMarketPanel";

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
    return (
        <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex flex-col px-5 py-6 sm:px-10">
                <div className="flex items-center justify-between">
                    <Link href="/" aria-label="ShursunT home">
                        <Wordmark />
                    </Link>
                    <ThemeToggle compact />
                </div>
                <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
                    <h1 className="text-[28px] font-bold">{title}</h1>
                    <p className="mb-6 mt-1 text-[14px] text-muted-foreground">{subtitle}</p>
                    {children}
                </div>
                <p className="text-[11px] text-faint">Analysis software. ShursunT never connects to a broker or places orders.</p>
            </div>
            <aside className="relative hidden overflow-hidden border-l bg-surface-2 lg:block" aria-label="Live market preview">
                <div className="grid-bg absolute inset-0 opacity-50" aria-hidden />
                <div className="relative flex h-full flex-col justify-between p-10">
                    <p className="max-w-md font-display text-[34px] font-bold leading-[1.1]">
                        One screen for NSE, crypto and IPOs — <span className="text-primary">with the models&apos; reasoning shown.</span>
                    </p>
                    <AuthMarketPanel />
                </div>
            </aside>
        </main>
    );
}
