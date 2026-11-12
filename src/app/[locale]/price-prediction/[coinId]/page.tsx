import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Play } from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Panel } from "@/components/terminal/Panel";
import { CoinChartIsland } from "@/components/site/CoinChartIsland";
import { Button } from "@/components/ui/button";
import { AssetAvatar } from "@/components/terminal/AssetAvatar";
import { getCoinData, getTopCoins } from "@/lib/coingecko";
import { fmtCompact, fmtPct, fmtPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ coinId: string }> };

export const revalidate = 300;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const coin = await getCoinData((await params).coinId);
    if (!coin) return { title: "Coin not found" };
    const title = `${coin.name} (${coin.symbol.toUpperCase()}) price, chart and model signal`;
    return {
        title,
        description: `${coin.name} at ${fmtPrice(coin.current_price, "crypto")} (${fmtPct(coin.price_change_percentage_24h)} 24h). Live candles and an eight-model BUY/SELL/HOLD analysis you can run yourself.`,
        alternates: { canonical: `/price-prediction/${coin.id}` },
        openGraph: { title, images: coin.image ? [coin.image] : [] },
    };
}

export default async function CoinPredictionPage({ params }: Props) {
    const { coinId } = await params;
    const [coin, top] = await Promise.all([getCoinData(coinId), getTopCoins(12)]);
    if (!coin) notFound();
    const sym = coin.symbol.toUpperCase();
    const others = top.filter((c) => c.id !== coin.id).slice(0, 8);
    const up = coin.price_change_percentage_24h >= 0;

    return (
        <>
            <SiteHeader />
            <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
                <Link href="/crypto" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="size-4" aria-hidden /> All coins
                </Link>
                <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-center gap-3">
                        <AssetAvatar symbol={sym} image={coin.image} size={48} />
                        <div>
                            <h1 className="text-[30px] font-extrabold leading-tight">{coin.name} price & signal</h1>
                            <p className="num text-[13px] text-muted-foreground">{sym} / USD</p>
                        </div>
                    </div>
                    <div className="text-left sm:text-right">
                        <div className="num text-[30px] font-semibold">{fmtPrice(coin.current_price, "crypto")}</div>
                        <div className={cn("num text-[14px]", up ? "text-up" : "text-down")}>{fmtPct(coin.price_change_percentage_24h)} today</div>
                    </div>
                </header>

                <dl className="panel grid grid-cols-2 divide-x sm:grid-cols-4">
                    {[
                        ["Market cap", `$${fmtCompact(coin.market_cap, "crypto")}`],
                        ["24h high", fmtPrice(coin.high_24h, "crypto")],
                        ["24h low", fmtPrice(coin.low_24h, "crypto")],
                        ["Day move", fmtPct(coin.price_change_percentage_24h)],
                    ].map(([k, v]) => (
                        <div key={k} className="px-4 py-3 [&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-t-0">
                            <dt className="label">{k}</dt>
                            <dd className="num mt-0.5 text-[15px] font-semibold">{v}</dd>
                        </div>
                    ))}
                </dl>

                <Panel title={`${sym}/USDT candles`} subtitle="Binance, with Yahoo Finance as fallback">
                    <CoinChartIsland symbol={sym} />
                </Panel>

                <section className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-[20px] font-bold">Want a forecast? Run the model, don&apos;t trust a headline.</h2>
                        <p className="mt-1 max-w-2xl text-[14px] text-muted-foreground">
                            The signal engine fetches 400 fresh candles, runs eight models and returns a call with target, invalidation level and every model&apos;s vote. It takes a few seconds and needs no account.
                        </p>
                    </div>
                    <Button asChild variant="primary" size="lg" className="shrink-0">
                        <Link href={`/predictions?predict=${sym}&type=crypto&timeframe=4h`}>
                            <Play aria-hidden /> Analyse {sym}
                        </Link>
                    </Button>
                </section>

                {others.length > 0 && (
                    <section aria-labelledby="others">
                        <h2 id="others" className="mb-3 text-[18px] font-bold">
                            Other large caps
                        </h2>
                        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-4">
                            {others.map((c) => (
                                <li key={c.id} className="bg-surface">
                                    <Link href={`/price-prediction/${c.id}`} className="flex items-center gap-2 px-3 py-3 hover:bg-surface-2">
                                        <AssetAvatar symbol={c.symbol} image={c.image} size={24} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-semibold">{c.name}</span>
                                            <span className={cn("num text-[11px]", c.price_change_percentage_24h >= 0 ? "text-up" : "text-down")}>{fmtPct(c.price_change_percentage_24h)}</span>
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                <p className="text-[11px] text-faint">Prices from CoinGecko, refreshed every few minutes. Not investment advice.</p>
            </main>
            <SiteFooter />
        </>
    );
}
