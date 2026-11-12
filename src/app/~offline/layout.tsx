import type { Metadata } from "next";
import "@/app/globals.css";

export const metadata: Metadata = { title: "Offline · ShursunT", robots: { index: false } };

export default function OfflineLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                {/* Match the visitor's colour scheme without needing the theme script. */}
                <script
                    dangerouslySetInnerHTML={{
                        __html: `try{var t=localStorage.getItem('theme');var d=t==='dark'||((!t||t==='system')&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}`,
                    }}
                />
            </head>
            <body>{children}</body>
        </html>
    );
}
