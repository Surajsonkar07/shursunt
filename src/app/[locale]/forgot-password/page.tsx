import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Reset password", robots: { index: false } };

export default function ForgotPasswordPage() {
    return (
        <AuthLayout title="Reset your password" subtitle="We'll email you a link to choose a new one.">
            <ForgotPasswordForm />
        </AuthLayout>
    );
}
