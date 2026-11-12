import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/site/Reveal";
import { GuestCta } from "@/components/site/GuestCta";
import { Sparkline } from "@/components/terminal/Sparkline";
import { getIndices } from "@/lib/market/indices";
import { getMarketList } from "@/lib/market/quotes";
import { fmtNumber, fmtPct, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

export const revalidate = 120;

export const metadata: Metadata = {
    title: { absolute: "ShursunT — market analysis terminal for NSE, crypto and IPOs" },
    alternates: { canonical: "/" },
};

const MODELS = [
    ["Technical ensemble", "RSI, MACD, Bollinger, ADX, Ichimoku and Supertrend vote together."],
    ["Gradient-boosted trees", "Trained on the last 400 candles of the same instrument, per request."],
    ["LSTM sequence model", "Reads the recent price path for continuation or exhaustion."],
    ["Support / resistance", "Clusters swing highs and lows; flags bounces and breakdowns."],
    ["Volume profile", "OBV divergence, volume spikes and weak-volume moves."],
    ["News sentiment", "Moneycontrol and Economic Times headlines, scored for tone."],
    ["Chart-pattern CNN", "Classifies the last window as a known structure."],
    ["Python engine", "Optional LSTM + XGBoost + OpenCV chart reading in ai_engine/."],
];

const COVERAGE = [
    ["NSE equities", "NIFTY 50 live, wider universe from your Supabase sync", "Yahoo Finance"],
    ["Indices", "NIFTY 50, SENSEX, BANK, IT, India VIX", "Yahoo Finance"],
    ["Crypto", "Top 100 coins, 7-day sparklines, USDT candles", "CoinGecko · Binance"],
    ["IPOs", "Open, upcoming, listed — bands, lots, subscription, listing return", "Groww"],
    ["Mutual funds", "Every AMFI scheme, returns and drawdown from NAV history", "AMFI via mfapi.in"],
];

export default async function Home() {
    const [indices, crypto, stocks] = await Promise.all([getIndices(), getMarketList("crypto"), getMarketList("stock")]);
    const coins = crypto.items.slice(0, 5);
    const movers = [...stocks.items.filter((s) => s.live)].sort((a, b) => Math.abs(b.price_change_percentage_24h) - Math.abs(a.price_change_percentage_24h)).slice(0, 5);

    return (
        <>
            <SiteHeader />
            <main id="main">
                {/* Hero */}
                <section className="relative overflow-hidden border-b">
                    <div className="grid-bg absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
                    <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
                        <div className="flex flex-col justify-center">
                            <p className="label mb-4">NSE · BSE · Crypto · IPOs · Mutual funds</p>
                            <h1 className="text-[40px] font-extrabold leading-[1.02] sm:text-[56px] lg:text-[64px]">
                                A market terminal that <span className="text-primary">shows its working.</span>
                            </h1>
                            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-muted-foreground">
                                Live prices and candles for Indian equities and crypto. Signals that list every model&apos;s vote, the invalidation level and the reward/risk — so you can disagree with them on purpose.
                            </p>
                            <div className="mt-7 flex flex-wrap gap-3">
                                <GuestCta />
                                <Button asChild size="lg">
                                    <Link href="/signup" prefetch={false}>Create free account</Link>
                                </Button>
                            </div>
                            <p className="mt-4 text-[12px] text-faint">No card. No broker link. Analysis only.</p>
                        </div>

                        <div className="panel self-center overflow-hidden shadow-float">
                            <div className="flex items-center justify-between border-b px-4 py-2.5">
                                <span className="label">Live board</span>
                                <span className="text-[11px] text-muted-foreground">{indices.live ? "Yahoo Finance · CoinGecko" : "Sample — feeds unreachable"}</span>
                            </div>
                            <div className="grid grid-cols-2 divide-x divide-y border-b sm:grid-cols-3 sm:divide-y-0">
                                {indices.items.slice(0, 3).map((i) => (
                                    <div key={i.symbol} className="px-4 py-3">
                                        <div className="label truncate">{i.name}</div>
                                        <div className="num mt-0.5 text-[17px] font-semibold">{fmtNumber(i.value)}</div>
                                        <div className={cn("num text-[12px]", i.changePercent >= 0 ? "text-up" : "text-down")}>{fmtPct(i.changePercent)}</div>
                                    </div>
                                ))}
                            </div>
                            <ul className="divide-y">
                                {coins.map((c) => (
                                    <li key={c.symbol}>
                                        <Link href={`/market/${c.symbol}?type=crypto`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                                            <span className="num w-14 text-[13px] font-semibold">{c.symbol}</span>
                                            <Sparkline data={c.sparkline} width={90} height={22} className="hidden sm:block" />
                                            <span className="num ml-auto text-[13px]">{fmtPrice(c.current_price, "crypto")}</span>
                                            <span className={cn("num w-16 text-right text-[12px]", c.price_change_percentage_24h >= 0 ? "text-up" : "text-down")}>{fmtPct(c.price_change_percentage_24h)}</span>
                                        </Link>
                                    </li>
                                ))}
                                {movers.map((s) => (
                                    <li key={s.symbol}>
                                        <Link href={`/market/${encodeURIComponent(s.symbol)}?type=stock`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                                            <span className="num w-24 truncate text-[13px] font-semibold">{s.symbol}</span>
                                            <span className="hidden truncate text-[11px] text-muted-foreground sm:block">{s.name}</span>
                                            <span className="num ml-auto text-[13px]">{fmtPrice(s.current_price, "stock")}</span>
                                            <span className={cn("num w-16 text-right text-[12px]", s.price_change_percentage_24h >= 0 ? "text-up" : "text-down")}>{fmtPct(s.price_change_percentage_24h)}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </section>

                {/* How a signal is made */}
                <section className="border-b" aria-labelledby="how">
                    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
                        <Reveal>
                            <p className="label mb-3">How a signal is made</p>
                            <h2 id="how" className="text-[32px] font-bold leading-tight sm:text-[40px]">
                                Eight opinions, one regime filter, one reward/risk check.
                            </h2>
                            <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                                Each model votes BUY, SELL or HOLD with its own confidence. Agreement raises the confluence level. A choppy-market filter and a 1.5× reward/risk floor can still overrule the vote — and the report tells you when they did.
                            </p>
                            <Button asChild variant="link" className="mt-4">
                                <Link href="/predictions">
                                    Run one now <ArrowRight className="size-4" aria-hidden />
                                </Link>
                            </Button>
                        </Reveal>
                        <ol className="divide-y border-y">
                            {MODELS.map(([name, text], i) => (
                                <Reveal as="li" key={name} delay={i * 0.04} className="grid grid-cols-[40px_1fr] gap-3 py-3.5 sm:grid-cols-[48px_200px_1fr]">
                                    <span className="num text-[13px] text-faint">{String(i + 1).padStart(2, "0")}</span>
                                    <span className="text-[14px] font-semibold">{name}</span>
                                    <span className="col-start-2 text-[13px] text-muted-foreground sm:col-start-auto">{text}</span>
                                </Reveal>
                            ))}
                        </ol>
                    </div>
                </section>

                {/* Coverage */}
                <section className="border-b bg-surface-2/50" aria-labelledby="coverage">
                    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
                        <Reveal>
                            <p className="label mb-3">Coverage</p>
                            <h2 id="coverage" className="max-w-2xl text-[32px] font-bold leading-tight sm:text-[40px]">
                                Every number says where it came from.
                            </h2>
                        </Reveal>
                        <div className="mt-8 overflow-hidden rounded-md border bg-surface">
                            <table className="w-full text-left text-[14px]">
                                <thead className="bg-surface-2">
                                    <tr className="[&>th]:label [&>th]:px-4 [&>th]:py-2.5">
                                        <th scope="col">Market</th>
                                        <th scope="col" className="hidden sm:table-cell">
                                            What you get
                                        </th>
                                        <th scope="col">Source</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {COVERAGE.map(([m, what, src]) => (
                                        <tr key={m}>
                                            <th scope="row" className="px-4 py-3 align-top font-semibold">
                                                {m}
                                                <span className="mt-0.5 block text-[12px] font-normal text-muted-foreground sm:hidden">{what}</span>
                                            </th>
                                            <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">{what}</td>
                                            <td className="num px-4 py-3 text-[12px] text-muted-foreground">{src}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="mt-3 text-[12px] text-faint">When a source is down the page says so and shows the last good data or a labelled sample — never a silent fake.</p>
                    </div>
                </section>

                {/* What it is not */}
                <section aria-labelledby="not">
                    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-2">
                        <Reveal>
                            <h2 id="not" className="text-[28px] font-bold leading-tight sm:text-[34px]">
                                What ShursunT is not
                            </h2>
                        </Reveal>
                        <Reveal delay={0.05}>
                            <ul className="space-y-3 text-[15px] text-muted-foreground">
                                <li>
                                    <span className="font-semibold text-foreground">Not a broker.</span> It never connects to a trading account, places orders or touches money.
                                </li>
                                <li>
                                    <span className="font-semibold text-foreground">Not advice.</span> Signals and AI picks are model output for research. They are wrong often enough that the invalidation level is printed first.
                                </li>
                                <li>
                                    <span className="font-semibold text-foreground">Not a black box.</span> The models, data sources and Python engine are in the repository; the status menu shows which ones are running.
                                </li>
                            </ul>
                            <div className="mt-6">
                                <GuestCta />
                            </div>
                        </Reveal>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </>
    );
}
