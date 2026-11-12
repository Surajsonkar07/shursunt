import { notFound } from "next/navigation";

// Any unmatched path under a locale renders [locale]/not-found.tsx (next-intl pattern).
export default function CatchAll() {
    notFound();
}
