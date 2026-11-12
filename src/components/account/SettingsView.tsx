"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { KeyRound, LogOut } from "lucide-react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { LanguageMenu } from "@/components/shell/LanguageMenu";
import { DataState } from "@/components/terminal/DataState";
import { useAuth } from "@/context/AuthContext";
import { useIntegrationStatus } from "@/hooks/useMarket";
import { getSupabase } from "@/lib/supabase-browser";
import { cn } from "@/lib/utils";

const schema = z.object({
    full_name: z.string().trim().max(80, "Keep it under 80 characters"),
    username: z
        .string()
        .trim()
        .max(32, "Up to 32 characters")
        .regex(/^[a-zA-Z0-9_.-]*$/, "Letters, numbers, dot, dash and underscore only"),
});
type FormValues = z.infer<typeof schema>;

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <div className="text-[13px] font-medium">{label}</div>
                {hint && <div className="text-[12px] text-muted-foreground">{hint}</div>}
            </div>
            {children}
        </div>
    );
}

export function SettingsView() {
    const { user, profile, signOut, configured } = useAuth();
    const status = useIntegrationStatus();
    const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { full_name: "", username: "" } });

    useEffect(() => {
        form.reset({ full_name: profile?.full_name ?? "", username: profile?.username ?? "" });
    }, [profile, form]);

    const save = form.handleSubmit(async (v) => {
        if (!user) return;
        const { error } = await (await getSupabase()).from("profiles").upsert({ id: user.id, email: user.email, full_name: v.full_name || null, username: v.username || null });
        if (error) toast.error("Profile not saved", { description: error.message });
        else toast.success("Profile saved");
    });

    const reset = async () => {
        if (!user?.email) return;
        const { error } = await (await getSupabase()).auth.resetPasswordForEmail(user.email, { redirectTo: `${window.location.origin}/login` });
        if (error) toast.error("Could not send the reset email", { description: error.message });
        else toast.success("Password reset email sent", { description: `Check ${user.email}.` });
    };

    const s = status.data;
    const services = s
        ? [
              ["Supabase (accounts, watchlists, saved signals)", s.supabase.configured && s.supabase.reachable !== false, s.supabase.configured ? "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY" : "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY"],
              ["Service role (server writes, admin)", s.serviceRole, "SUPABASE_SERVICE_ROLE_KEY"],
              ["OpenRouter (AI picks)", s.openrouter, "OPENROUTER_API_KEY"],
              ["Python AI engine", s.pythonEngine.online, `AI_ENGINE_URL (now ${s.pythonEngine.url})`],
              ["Mailjet (sign-up OTP email)", s.mailjet, "MAILJET_API_KEY, MAILJET_SECRET_KEY, MAILJET_SENDER_EMAIL"],
              ["Cron secret (/api/sync, /api/cron/*)", s.cronSecret, "CRON_SECRET"],
              ["IndianAPI (optional NSE extras)", s.indianApi, "INDIAN_API_KEY"],
          ]
        : [];

    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <PageHeader kicker="Account" title="Settings" />

            <Panel title="Profile" subtitle={user?.email}>
                {!configured || !user ? (
                    <DataState kind="config" title="Sign in to edit your profile" />
                ) : (
                    <form onSubmit={save} className="grid gap-4 p-4 sm:grid-cols-2" noValidate>
                        <div className="space-y-1.5">
                            <Label htmlFor="full_name">Full name</Label>
                            <Input id="full_name" autoComplete="name" aria-invalid={!!form.formState.errors.full_name} {...form.register("full_name")} />
                            {form.formState.errors.full_name && <p className="text-[12px] text-down">{form.formState.errors.full_name.message}</p>}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="username">Username</Label>
                            <Input id="username" autoComplete="username" aria-invalid={!!form.formState.errors.username} {...form.register("username")} />
                            {form.formState.errors.username && <p className="text-[12px] text-down">{form.formState.errors.username.message}</p>}
                        </div>
                        <div className="sm:col-span-2">
                            <Button type="submit" variant="primary" size="sm" disabled={form.formState.isSubmitting || !form.formState.isDirty}>
                                {form.formState.isSubmitting ? "Saving…" : "Save profile"}
                            </Button>
                        </div>
                    </form>
                )}
            </Panel>

            <Panel title="Appearance">
                <div className="divide-y">
                    <Row label="Theme" hint="System follows your device's light/dark setting.">
                        <ThemeToggle />
                    </Row>
                    <Row label="Language" hint="Navigation and form labels.">
                        <LanguageMenu />
                    </Row>
                </div>
            </Panel>

            {user && (
                <Panel title="Security">
                    <div className="divide-y">
                        <Row label="Password" hint="We email you a secure link to set a new password.">
                            <Button size="sm" onClick={reset}>
                                <KeyRound aria-hidden /> Send reset link
                            </Button>
                        </Row>
                        <Row label="Sign out" hint="You are signed out automatically after 30 minutes without activity.">
                            <Button size="sm" variant="outline" onClick={() => void signOut()}>
                                <LogOut aria-hidden /> Sign out
                            </Button>
                        </Row>
                    </div>
                </Panel>
            )}

            <Panel title="Data and services" subtitle="What is configured on this deployment. Values are never shown.">
                {status.isLoading ? (
                    <div className="space-y-2 p-4">
                        <span className="skeleton block h-4 w-2/3" />
                        <span className="skeleton block h-4 w-1/2" />
                    </div>
                ) : (
                    <ul className="divide-y">
                        {services.map(([name, ok, env]) => (
                            <li key={name as string} className="flex items-start gap-3 px-4 py-2.5">
                                <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", ok ? "bg-up" : "bg-warn")} />
                                <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-medium">{name}</div>
                                    <div className="num truncate text-[11px] text-muted-foreground">{env}</div>
                                </div>
                                <span className="text-[11px] text-muted-foreground">{ok ? "ready" : "not set / offline"}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
        </div>
    );
}
