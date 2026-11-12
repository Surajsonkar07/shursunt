import { AppShell } from "@/components/shell/AppShell";

export default function TerminalLayout({ children }: { children: React.ReactNode }) {
    return <AppShell>{children}</AppShell>;
}
