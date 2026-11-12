import type { Metadata } from "next";
import { Suspense } from "react";
import AuthForm from "@/components/auth/AuthForm";
import { AuthLayout } from "@/components/auth/AuthLayout";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to ShursunT to sync your watchlist and signal history." };

export default function LoginPage() {
    return (
        <AuthLayout title="Sign in" subtitle="Your watchlist and signal history, on every device.">
            <Suspense>
                <AuthForm mode="login" />
            </Suspense>
        </AuthLayout>
    );
}
