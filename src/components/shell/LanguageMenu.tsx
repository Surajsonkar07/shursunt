"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/routing";
import { Segmented } from "@/components/ui/segmented";

const LOCALES = [
    { value: "en", label: "EN" },
    { value: "hi", label: "हि" },
    { value: "es", label: "ES" },
] as const;

export function LanguageMenu() {
    const locale = useLocale() as (typeof LOCALES)[number]["value"];
    const router = useRouter();
    const pathname = usePathname();
    const [pending, startTransition] = useTransition();
    return (
        <Segmented
            label="Language"
            size="xs"
            value={locale}
            options={LOCALES}
            onChange={(next) => startTransition(() => router.replace(pathname, { locale: next }))}
            className={pending ? "opacity-60" : undefined}
        />
    );
}
