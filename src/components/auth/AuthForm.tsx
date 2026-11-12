"use client";

import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Eye, EyeOff, Loader2, X } from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase-browser";
import { useAuth } from "@/context/AuthContext";
import { guestModeEnabled } from "@/lib/guest";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const RULES = [
    { id: "len", label: "8+ characters", test: (p: string) => p.length >= 8 },
    { id: "upper", label: "An uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
    { id: "lower", label: "A lowercase letter", test: (p: string) => /[a-z]/.test(p) },
    { id: "num", label: "A number", test: (p: string) => /\d/.test(p) },
    { id: "sym", label: "A symbol", test: (p: string) => /[^A-Za-z0-9]/.test(p) },
];

const strongPassword = z.string().refine((p) => RULES.every((r) => r.test(p)), "Password does not meet every requirement");

const loginSchema = z.object({ email: z.string().trim().email("Enter a valid email"), password: z.string().min(1, "Enter your password") });
const signupSchema = z.object({
    name: z.string().trim().min(2, "Enter your name").max(80),
    email: z.string().trim().email("Enter a valid email"),
    password: strongPassword,
});
type LoginValues = z.infer<typeof loginSchema>;
type SignupValues = z.infer<typeof signupSchema>;

function safeNext(next: string | null) {
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

function PasswordField({ id, registration, invalid, autoComplete }: { id: string; registration: ReturnType<ReturnType<typeof useForm>["register"]>; invalid: boolean; autoComplete: string }) {
    const [show, setShow] = useState(false);
    return (
        <div className="relative">
            <Input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} aria-invalid={invalid} className="pr-11" {...registration} />
            <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                aria-label={show ? "Hide password" : "Show password"}
            >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
        </div>
    );
}

function GuestButton() {
    const { startGuest } = useAuth();
    const params = useSearchParams();
    if (!guestModeEnabled()) return null;
    return (
        <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
                startGuest();
                // Full navigation so the proxy sees the new cookie (a prefetched redirect may be cached).
                window.location.assign(`${window.location.origin}${safeNext(params.get("next"))}`);
            }}
        >
            Continue without an account
        </Button>
    );
}

function NotConfigured() {
    return (
        <div className="space-y-4">
            <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[13px]">
                Accounts are not set up on this deployment (Supabase environment variables are missing). Every analysis feature still works in guest mode.
            </p>
            <GuestButton />
        </div>
    );
}

function LoginForm() {
    const router = useRouter();
    const params = useSearchParams();
    const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
    const [error, setError] = useState<string | null>(null);
    const submit = form.handleSubmit(async (v) => {
        setError(null);
        const { error: e } = await (await getSupabase()).auth.signInWithPassword({ email: v.email, password: v.password });
        if (e) {
            setError(e.message === "Invalid login credentials" ? "That email and password do not match." : e.message);
            return;
        }
        toast.success("Signed in");
        router.replace(safeNext(params.get("next")));
        router.refresh();
    });
    const errs = form.formState.errors;
    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!errs.email} {...form.register("email")} />
                {errs.email && <p className="text-[12px] text-down">{errs.email.message}</p>}
            </div>
            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <Link href="/forgot-password" className="text-[12px] text-primary hover:underline">
                        Forgot password?
                    </Link>
                </div>
                <PasswordField id="password" autoComplete="current-password" invalid={!!errs.password} registration={form.register("password")} />
                {errs.password && <p className="text-[12px] text-down">{errs.password.message}</p>}
            </div>
            {error && (
                <p role="alert" className="rounded-sm bg-down-soft px-3 py-2 text-[13px] text-down">
                    {error}
                </p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
                Sign in
            </Button>
            <GuestButton />
            <p className="text-center text-[13px] text-muted-foreground">
                New here?{" "}
                <Link href="/signup" className="font-medium text-primary hover:underline">
                    Create an account
                </Link>
            </p>
        </form>
    );
}

function OtpStep({ email, name, password, onBack }: { email: string; name: string; password: string; onBack: () => void }) {
    const router = useRouter();
    const [digits, setDigits] = useState(["", "", "", "", "", ""]);
    const [busy, setBusy] = useState(false);
    const [cooldown, setCooldown] = useState(60);
    const refs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        refs.current[0]?.focus();
    }, []);
    useEffect(() => {
        if (cooldown <= 0) return;
        const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    const set = (i: number, v: string) => {
        if (!/^\d*$/.test(v)) return;
        const next = [...digits];
        if (v.length > 1) {
            v.slice(0, 6).split("").forEach((c, k) => (next[k] = c));
            setDigits(next);
            refs.current[Math.min(v.length, 5)]?.focus();
            return;
        }
        next[i] = v;
        setDigits(next);
        if (v && i < 5) refs.current[i + 1]?.focus();
    };

    const verify = async (e: React.FormEvent) => {
        e.preventDefault();
        const code = digits.join("");
        if (code.length !== 6) return toast.error("Enter all six digits");
        setBusy(true);
        try {
            const res = await fetch("/api/auth/verify-email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, code, password, fullName: name }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Verification failed");
            const { error } = await (await getSupabase()).auth.signInWithPassword({ email, password });
            if (error) throw error;
            toast.success("Account created");
            router.replace("/dashboard");
        } catch (err) {
            toast.error((err as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const resend = async () => {
        setBusy(true);
        try {
            const res = await fetch("/api/auth/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, fullName: name }) });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            toast.success("New code sent");
            setCooldown(60);
            setDigits(["", "", "", "", "", ""]);
            refs.current[0]?.focus();
        } catch (err) {
            toast.error((err as Error).message || "Could not resend");
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={verify} className="space-y-5">
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
                <ArrowLeft className="size-4" aria-hidden /> Change details
            </button>
            <div>
                <h2 className="text-xl font-bold">Check your email</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">
                    We sent a six-digit code to <span className="font-medium text-foreground">{email}</span>. It expires in 10 minutes.
                </p>
            </div>
            <fieldset>
                <legend className="sr-only">Verification code</legend>
                <div className="flex justify-between gap-2">
                    {digits.map((d, i) => (
                        <input
                            key={i}
                            ref={(el) => {
                                refs.current[i] = el;
                            }}
                            value={d}
                            onChange={(e) => set(i, e.target.value)}
                            onKeyDown={(e) => e.key === "Backspace" && !digits[i] && i > 0 && refs.current[i - 1]?.focus()}
                            inputMode="numeric"
                            autoComplete={i === 0 ? "one-time-code" : "off"}
                            maxLength={6}
                            aria-label={`Digit ${i + 1}`}
                            className="num h-12 w-full min-w-0 rounded-sm border border-input bg-surface text-center text-lg font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                        />
                    ))}
                </div>
            </fieldset>
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                {busy && <Loader2 className="animate-spin" aria-hidden />}
                Verify and create account
            </Button>
            <p className="text-center text-[13px] text-muted-foreground">
                Didn&apos;t get it?{" "}
                <button type="button" onClick={resend} disabled={cooldown > 0 || busy} className="font-medium text-primary hover:underline disabled:text-faint disabled:no-underline">
                    {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </button>
            </p>
        </form>
    );
}

function SignupForm() {
    const form = useForm<SignupValues>({ resolver: zodResolver(signupSchema), defaultValues: { name: "", email: "", password: "" }, mode: "onTouched" });
    const [otpFor, setOtpFor] = useState<SignupValues | null>(null);
    const [error, setError] = useState<string | null>(null);
    const pwd = useWatch({ control: form.control, name: "password" });
    const submit = form.handleSubmit(async (v) => {
        setError(null);
        const res = await fetch("/api/auth/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: v.email, fullName: v.name }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            setError(data.error || "Could not send the verification code.");
            return;
        }
        toast.success("Verification code sent");
        setOtpFor(v);
    });
    if (otpFor) return <OtpStep email={otpFor.email} name={otpFor.name} password={otpFor.password} onBack={() => setOtpFor(null)} />;
    const errs = form.formState.errors;
    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" autoComplete="name" aria-invalid={!!errs.name} {...form.register("name")} />
                {errs.name && <p className="text-[12px] text-down">{errs.name.message}</p>}
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!errs.email} {...form.register("email")} />
                {errs.email && <p className="text-[12px] text-down">{errs.email.message}</p>}
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <PasswordField id="password" autoComplete="new-password" invalid={!!errs.password} registration={form.register("password")} />
                {errs.password && (
                    <p role="alert" className="text-[12px] text-down">
                        {errs.password.message}
                    </p>
                )}
                <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-1" aria-label="Password requirements">
                    {RULES.map((r) => {
                        const ok = r.test(pwd || "");
                        return (
                            <li key={r.id} className={cn("flex items-center gap-1.5 text-[12px]", ok ? "text-up" : "text-muted-foreground")}>
                                {ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                                {r.label}
                                <span className="sr-only">{ok ? "met" : "not met"}</span>
                            </li>
                        );
                    })}
                </ul>
            </div>
            {error && (
                <p role="alert" className="rounded-sm bg-down-soft px-3 py-2 text-[13px] text-down">
                    {error}
                </p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="animate-spin" aria-hidden />}
                Email me a code
            </Button>
            <GuestButton />
            <p className="text-center text-[13px] text-muted-foreground">
                Already have an account?{" "}
                <Link href="/login" className="font-medium text-primary hover:underline">
                    Sign in
                </Link>
            </p>
        </form>
    );
}

/** Shown when the user lands from a password-reset email (Supabase PASSWORD_RECOVERY event). */
function NewPasswordForm() {
    const router = useRouter();
    const form = useForm<{ password: string }>({ resolver: zodResolver(z.object({ password: strongPassword })), defaultValues: { password: "" } });
    const submit = form.handleSubmit(async (v) => {
        const { error } = await (await getSupabase()).auth.updateUser({ password: v.password });
        if (error) return void toast.error(error.message);
        toast.success("Password updated");
        router.replace("/dashboard");
    });
    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <h2 className="text-xl font-bold">Set a new password</h2>
            <div className="space-y-1.5">
                <Label htmlFor="new-password">New password</Label>
                <PasswordField id="new-password" autoComplete="new-password" invalid={!!form.formState.errors.password} registration={form.register("password")} />
                {form.formState.errors.password && <p className="text-[12px] text-down">{form.formState.errors.password.message}</p>}
            </div>
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
                Save password
            </Button>
        </form>
    );
}

export default function AuthForm({ mode }: { mode: "login" | "signup" }) {
    const [recovery, setRecovery] = useState(false);
    useEffect(() => {
        if (!isSupabaseConfigured) return;
        let off: (() => void) | undefined;
        let live = true;
        void getSupabase().then((sb) => {
            if (!live) return;
            const { data } = sb.auth.onAuthStateChange((event: string) => {
                if (event === "PASSWORD_RECOVERY") setRecovery(true);
            });
            off = () => data.subscription.unsubscribe();
        });
        return () => {
            live = false;
            off?.();
        };
    }, []);
    if (!isSupabaseConfigured) return <NotConfigured />;
    if (recovery) return <NewPasswordForm />;
    return mode === "login" ? <LoginForm /> : <SignupForm />;
}
