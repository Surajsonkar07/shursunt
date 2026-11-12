"use client";

import { useMemo, useState } from "react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { Segmented } from "@/components/ui/segmented";
import { DataState, LiveDot, RetryButton } from "@/components/terminal/DataState";
import { Change } from "@/components/terminal/Price";
import { MarketTable } from "./MarketTable";
import { Heatmap } from "./Heatmap";
import { useMarketList } from "@/hooks/useMarket";
import { fmtClockIST, fmtCompact } from "@/lib/format";
import type { AssetType, MarketList } from "@/lib/market/types";

function FeedLine({ list }: { list?: MarketList }) {
    if (!list) return null;
    const state = list.source === "none" ? "off" : list.liveCount > 0 ? "live" : "stale";
    const label =
        list.source === "none"
            ? "No data source reachable"
            : `${list.liveCount ? `${list.liveCount} live from ${list.liveSource}` : "Cache only"}${list.source === "live+cache" ? ` + ${list.items.length - list.liveCount} from Supabase` : ""} · updated ${fmtClockIST(list.updatedAt)}`;
    return <LiveDot state={state} label={label} />;
}

function Summary({ list, type }: { list: MarketList; type: AssetType }) {
    const items = list.items.filter((i) => Number.isFinite(i.price_change_percentage_24h));
    const adv = items.filter((i) => i.price_change_percentage_24h > 0).length;
    const dec = items.filter((i) => i.price_change_percentage_24h < 0).length;
    const cap = items.reduce((s, i) => s + (i.market_cap ?? 0), 0);
    const capWeighted = cap ? items.reduce((s, i) => s + (i.market_cap ?? 0) * i.price_change_percentage_24h, 0) / cap : 0;
    const top = [...items].sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h)[0];
    const btc = list.items.find((i) => i.symbol === "BTC");
    const cells = [
        { label: type === "stock" ? "Tracked stocks" : "Tracked coins", value: <span className="num">{items.length}</span> },
        {
            label: "Advancing / declining",
            value: (
                <span className="num">
                    <span className="text-up">{adv}</span> / <span className="text-down">{dec}</span>
                </span>
            ),
        },
        { label: "Cap-weighted move", value: <Change value={capWeighted} /> },
        type === "crypto" && btc && cap
            ? { label: "BTC dominance (of list)", value: <span className="num">{(((btc.market_cap ?? 0) / cap) * 100).toFixed(1)}%</span> }
            : { label: "Combined market cap", value: <span className="num">{fmtCompact(cap, type)}</span> },
        top ? { label: "Best performer", value: <span className="num">{top.symbol} <Change value={top.price_change_percentage_24h} showArrow={false} /></span> } : null,
    ].filter(Boolean) as { label: string; value: React.ReactNode }[];
    return (
        <div className="panel grid grid-cols-2 divide-x divide-y sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 [&>*]:border-border">
            {cells.map((c) => (
                <div key={c.label} className="min-w-0 px-3 py-2.5">
                    <div className="label truncate">{c.label}</div>
                    <div className="mt-0.5 truncate text-[15px] font-semibold">{c.value}</div>
                </div>
            ))}
        </div>
    );
}

export function MarketDesk({
    mode,
    initialStock,
    initialCrypto,
}: {
    mode: "screener" | "stock" | "crypto";
    initialStock?: MarketList;
    initialCrypto?: MarketList;
}) {
    const [tab, setTab] = useState<AssetType>(mode === "crypto" ? "crypto" : "stock");
    const type: AssetType = mode === "screener" ? tab : mode;
    const stock = useMarketList("stock", initialStock);
    const crypto = useMarketList("crypto", initialCrypto);
    const q = type === "stock" ? stock : crypto;
    const list = q.data;
    const items = useMemo(() => list?.items ?? [], [list]);

    const header = {
        screener: {
            kicker: "Markets",
            title: "Screener",
            description: "Every instrument ShursunT tracks — NIFTY 50 live from Yahoo Finance plus the wider NSE universe synced to Supabase, and the top 100 coins from CoinGecko. Sort, filter and star.",
        },
        stock: {
            kicker: "Markets",
            title: "NSE equities",
            description: "NIFTY 50 constituents refreshed every minute while the market is open, with the rest of the synced NSE universe behind them. Tile size follows market cap.",
        },
        crypto: {
            kicker: "Markets",
            title: "Crypto",
            description: "Top 100 coins by market cap from CoinGecko with 7-day sparklines. Charts and signals use Binance USDT pairs.",
        },
    }[mode];

    return (
        <div className="space-y-4">
            <PageHeader
                {...header}
                meta={<FeedLine list={list} />}
                actions={
                    mode === "screener" ? (
                        <Segmented
                            label="Universe"
                            value={tab}
                            options={[
                                { value: "stock", label: "NSE", count: stock.data?.items.length },
                                { value: "crypto", label: "Crypto", count: crypto.data?.items.length },
                            ]}
                            onChange={setTab}
                        />
                    ) : undefined
                }
            />

            {list && list.items.length > 0 && <Summary list={list} type={type} />}

            {list?.notes.length ? (
                <p className="rounded-sm border bg-warn-soft px-3 py-2 text-[12px]">{list.notes.join(" · ")}</p>
            ) : null}

            {mode !== "screener" && items.length > 0 && (
                <Panel title="Heatmap" subtitle="Top 50 by market cap · colour shows the 24h move, capped at ±4%">
                    <Heatmap items={items} max={50} />
                </Panel>
            )}

            <Panel title={type === "stock" ? "NSE instruments" : "Coins"} bodyClassName="flex flex-col">
                {!q.isLoading && items.length === 0 ? (
                    <DataState kind="offline" title="No market data right now" action={<RetryButton onClick={() => q.refetch()} />}>
                        {type === "stock"
                            ? "Yahoo Finance did not respond and the Supabase cache is empty or unreachable. Run /api/sync (or scripts/seed-stocks.ts) to fill the cache."
                            : "CoinGecko did not respond (it rate-limits shared IPs) and the Supabase cache is empty. Try again in a minute."}
                    </DataState>
                ) : (
                    <MarketTable items={items} loading={q.isLoading} showSpark={type === "crypto"} caption={type === "stock" ? "NSE instruments" : "Crypto coins"} />
                )}
            </Panel>
        </div>
    );
}
