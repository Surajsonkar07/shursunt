import type { Metadata } from "next";
import { Suspense } from "react";
import AuthForm from "@/components/auth/AuthForm";
import { AuthLayout } from "@/components/auth/AuthLayout";

export const metadata: Metadata = { title: "Create account", description: "Create a free ShursunT account." };

export default function SignupPage() {
    return (
        <AuthLayout title="Create your account" subtitle="Free. We confirm your email with a six-digit code.">
            <Suspense>
                <AuthForm mode="signup" />
            </Suspense>
        </AuthLayout>
    );
}
