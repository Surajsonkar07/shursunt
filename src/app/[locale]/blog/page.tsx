import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { BlogIndex } from "@/components/blog/BlogIndex";
import { blogPosts } from "@/lib/mock/blogItems";

export const metadata: Metadata = {
    title: "Journal",
    description: "Notes on markets, crypto and the models behind ShursunT's signals.",
    alternates: { canonical: "/blog" },
};

export default function BlogPage() {
    const posts = [...blogPosts].sort((a, b) => b.date.localeCompare(a.date));
    return (
        <>
            <SiteHeader />
            <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
                <p className="label">Journal</p>
                <h1 className="mt-1 text-[36px] font-extrabold sm:text-[48px]">Market notes</h1>
                <p className="mt-2 max-w-xl text-[15px] text-muted-foreground">Analysis, explainers and news. Opinions are the authors&apos;; nothing here is investment advice.</p>
                <BlogIndex posts={posts} />
            </main>
            <SiteFooter />
        </>
    );
}
