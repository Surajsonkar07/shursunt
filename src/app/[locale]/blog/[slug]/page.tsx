import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { blogPosts } from "@/lib/mock/blogItems";
import { fmtDateIST } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
    return blogPosts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const post = blogPosts.find((p) => p.slug === slug);
    if (!post) return { title: "Not found" };
    return {
        title: post.title,
        description: post.excerpt,
        alternates: { canonical: `/blog/${post.slug}` },
        openGraph: { type: "article", title: post.title, description: post.excerpt, images: [post.image], publishedTime: post.date, authors: [post.author] },
    };
}

/** The post bodies are simple markdown: ## / ### headings and paragraphs. */
function Body({ content }: { content: string }) {
    const blocks = content
        .split("\n")
        .map((l) => l.trim())
        .join("\n")
        .split(/\n{2,}/)
        .map((b) => b.trim())
        .filter(Boolean);
    return (
        <div className="space-y-5 text-[17px] leading-[1.75]">
            {blocks.map((b, i) => {
                if (b.startsWith("### ")) return <h3 key={i} className="pt-2 text-[21px] font-bold">{b.slice(4)}</h3>;
                if (b.startsWith("## ")) return <h2 key={i} className="pt-4 text-[26px] font-bold">{b.slice(3)}</h2>;
                if (/^[-*] /m.test(b))
                    return (
                        <ul key={i} className="list-disc space-y-1 pl-6">
                            {b.split("\n").map((li) => (
                                <li key={li}>{li.replace(/^[-*] /, "")}</li>
                            ))}
                        </ul>
                    );
                return <p key={i}>{b.replace(/\*\*(.+?)\*\*/g, "$1")}</p>;
            })}
        </div>
    );
}

export default async function PostPage({ params }: Props) {
    const { slug } = await params;
    const post = blogPosts.find((p) => p.slug === slug);
    if (!post) notFound();
    const others = blogPosts.filter((p) => p.slug !== post.slug).slice(0, 3);
    return (
        <>
            <SiteHeader />
            <main id="main">
                <article className="mx-auto max-w-[720px] px-4 py-10 sm:px-6">
                    <Link href="/blog" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
                        <ArrowLeft className="size-4" aria-hidden /> Journal
                    </Link>
                    <p className="label mt-6">
                        {post.category} · {post.readTime} read
                    </p>
                    <h1 className="mt-2 text-[34px] font-extrabold leading-[1.1] sm:text-[44px]">{post.title}</h1>
                    <p className="mt-3 text-[18px] text-muted-foreground">{post.excerpt}</p>
                    <p className="mt-4 text-[13px] text-faint">
                        {post.author} · {fmtDateIST(post.date)}
                    </p>
                    <div className="relative mt-8 aspect-[16/9] overflow-hidden rounded-md bg-surface-2">
                        <Image src={post.image} alt="" fill sizes="(min-width: 768px) 720px, 100vw" className="object-cover" priority />
                    </div>
                    <aside className="mt-8 rounded-md border-l-2 border-accent bg-accent-soft px-4 py-3">
                        <p className="label text-accent">Summary</p>
                        <p className="mt-1 text-[14px] leading-relaxed">{post.aiSummary}</p>
                    </aside>
                    <div className="mt-8">
                        <Body content={post.content} />
                    </div>
                    {post.mentionedCoins.length > 0 && (
                        <div className="mt-10 border-t pt-6">
                            <p className="label mb-3">Mentioned</p>
                            <div className="flex flex-wrap gap-2">
                                {post.mentionedCoins.map((c) => (
                                    <Link key={c.id} href={`/price-prediction/${c.id}`} className="num rounded-sm border px-2.5 py-1 text-[13px] hover:border-primary hover:text-primary">
                                        {c.symbol}
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}
                </article>
                <section className="border-t bg-surface-2/50">
                    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
                        <p className="label mb-4">More notes</p>
                        <ul className="grid gap-6 sm:grid-cols-3">
                            {others.map((p) => (
                                <li key={p.slug}>
                                    <Link href={`/blog/${p.slug}`} className="group">
                                        <span className="label">{p.category}</span>
                                        <h2 className="mt-1 font-display text-[18px] font-bold leading-snug group-hover:text-primary">{p.title}</h2>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </>
    );
}
