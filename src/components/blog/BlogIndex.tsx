"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { fmtDateIST } from "@/lib/format";
import type { BlogPost } from "@/lib/mock/blogItems";

type Cat = "All" | BlogPost["category"];

export function BlogIndex({ posts }: { posts: BlogPost[] }) {
    const [cat, setCat] = useState<Cat>("All");
    const [q, setQ] = useState("");
    const list = useMemo(
        () => posts.filter((p) => (cat === "All" || p.category === cat) && (!q || `${p.title} ${p.excerpt}`.toLowerCase().includes(q.toLowerCase()))),
        [posts, cat, q],
    );
    const [lead, ...rest] = list;

    return (
        <div className="mt-8 space-y-8">
            <div className="flex flex-wrap items-center gap-3">
                <Segmented label="Category" value={cat} options={(["All", "News", "Analysis", "Education"] as const).map((c) => ({ value: c, label: c }))} onChange={setCat} />
                <div className="relative w-full sm:ml-auto sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" className="h-9 w-full rounded-sm border border-input bg-surface pl-9 pr-3 text-sm focus-visible:border-primary focus-visible:outline-none" />
                </div>
            </div>

            {!lead ? (
                <p className="py-12 text-center text-muted-foreground">No notes match.</p>
            ) : (
                <>
                    <Link href={`/blog/${lead.slug}`} className="group grid gap-6 border-b pb-8 md:grid-cols-[1.2fr_1fr]">
                        <div className="relative aspect-[16/9] overflow-hidden rounded-md bg-surface-2">
                            <Image src={lead.image} alt="" fill sizes="(min-width: 768px) 60vw, 100vw" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" priority />
                        </div>
                        <div className="flex flex-col justify-center">
                            <span className="label">
                                {lead.category} · {lead.readTime}
                            </span>
                            <h2 className="mt-2 text-[28px] font-bold leading-tight group-hover:text-primary">{lead.title}</h2>
                            <p className="mt-3 text-[15px] text-muted-foreground">{lead.excerpt}</p>
                            <p className="mt-4 text-[12px] text-faint">
                                {lead.author} · {fmtDateIST(lead.date)}
                            </p>
                        </div>
                    </Link>
                    <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                        {rest.map((p) => (
                            <li key={p.slug}>
                                <Link href={`/blog/${p.slug}`} className="group block">
                                    <div className="relative aspect-[16/10] overflow-hidden rounded-md bg-surface-2">
                                        <Image src={p.image} alt="" fill sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                                    </div>
                                    <span className="label mt-3 block">
                                        {p.category} · {p.readTime}
                                    </span>
                                    <h3 className="mt-1 font-display text-[19px] font-bold leading-snug group-hover:text-primary">{p.title}</h3>
                                    <p className="mt-1.5 line-clamp-2 text-[13px] text-muted-foreground">{p.excerpt}</p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </div>
    );
}
