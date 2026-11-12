"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, MailCheck } from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const schema = z.object({ email: z.string().trim().email("Enter a valid email") });

export function ForgotPasswordForm() {
    const [sentTo, setSentTo] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const form = useForm<{ email: string }>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

    if (!isSupabaseConfigured) {
        return <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[13px]">Accounts are not configured on this deployment.</p>;
    }

    if (sentTo) {
        return (
            <div className="space-y-4" role="status">
                <MailCheck className="size-8 text-up" aria-hidden />
                <p className="text-[14px]">
                    If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its way. Open it on this device to set a new password.
                </p>
                <Link href="/login" className="text-[13px] font-medium text-primary hover:underline">
                    Back to sign in
                </Link>
            </div>
        );
    }

    const submit = form.handleSubmit(async ({ email }) => {
        setError(null);
        const { error: e } = await (await getSupabase()).auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/login` });
        if (e) setError(e.message);
        else setSentTo(email);
    });

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!form.formState.errors.email} {...form.register("email")} />
                {form.formState.errors.email && <p className="text-[12px] text-down">{form.formState.errors.email.message}</p>}
            </div>
            {error && (
                <p role="alert" className="rounded-sm bg-down-soft px-3 py-2 text-[13px] text-down">
                    {error}
                </p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
                Send reset link
            </Button>
            <p className="text-center text-[13px]">
                <Link href="/login" className="text-primary hover:underline">
                    Back to sign in
                </Link>
            </p>
        </form>
    );
}
