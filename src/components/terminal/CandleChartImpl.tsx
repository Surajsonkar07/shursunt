"use client";

import { useEffect, useRef } from "react";
import {
    createChart,
    CandlestickSeries,
    HistogramSeries,
    LineStyle,
    ColorType,
    type IChartApi,
    type ISeriesApi,
    type IPriceLine,
    type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/market/types";

export interface PriceLevel {
    price: number;
    label: string;
    tone: "up" | "down" | "primary" | "muted";
}

function cssVar(name: string): string {
    if (typeof window === "undefined") return "#888";
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return raw ? toRgb(raw) : "#888";
}

/**
 * lightweight-charts parses rgb/hex only. Modern browsers echo OKLCH back as lab()/oklch()
 * from fillStyle, so paint one pixel and read it back as sRGB bytes.
 */
function toRgb(color: string): string {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "#888888";
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

function withAlpha(color: string, alpha: number): string {
    if (color.startsWith("#") && color.length === 7) {
        const r = parseInt(color.slice(1, 3), 16);
        const g = parseInt(color.slice(3, 5), 16);
        const b = parseInt(color.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return color.replace(/rgba?\(([^)]+)\)/, (_m, inner: string) => {
        const [r, g, b] = inner.split(",").map((x) => x.trim());
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    });
}

export default function CandleChartImpl({
    candles,
    height,
    levels = [],
    themeKey,
    decimals,
}: {
    candles: Candle[];
    height: number;
    levels?: PriceLevel[];
    themeKey: string;
    decimals: number;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const linesRef = useRef<IPriceLine[]>([]);

    // Create / re-theme the chart.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const up = cssVar("--up");
        const down = cssVar("--down");
        const text = cssVar("--muted-foreground");
        const grid = cssVar("--border");
        const chart = createChart(el, {
            width: el.clientWidth,
            height,
            layout: {
                background: { type: ColorType.Solid, color: "transparent" },
                textColor: text,
                fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim() || "monospace",
                fontSize: 11,
                attributionLogo: false,
            },
            grid: { vertLines: { color: withAlpha(grid, 0.5) }, horzLines: { color: withAlpha(grid, 0.5) } },
            rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.22 } },
            timeScale: { borderColor: grid, timeVisible: true, secondsVisible: false, rightOffset: 4 },
            crosshair: { mode: 1 },
            handleScroll: { vertTouchDrag: false },
        });
        const candle = chart.addSeries(CandlestickSeries, {
            upColor: up,
            downColor: down,
            borderVisible: false,
            wickUpColor: up,
            wickDownColor: down,
            priceFormat: { type: "price", precision: decimals, minMove: 1 / 10 ** decimals },
        });
        const vol = chart.addSeries(HistogramSeries, {
            priceScaleId: "vol",
            priceFormat: { type: "volume" },
            lastValueVisible: false,
            priceLineVisible: false,
        });
        chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        chartRef.current = chart;
        candleRef.current = candle;
        volRef.current = vol;

        const ro = new ResizeObserver(([entry]) => {
            chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
        });
        ro.observe(el);
        return () => {
            ro.disconnect();
            chart.remove();
            chartRef.current = null;
            candleRef.current = null;
            volRef.current = null;
            linesRef.current = [];
        };
    }, [height, themeKey, decimals]);

    // Data
    useEffect(() => {
        const candle = candleRef.current;
        const vol = volRef.current;
        if (!candle || !vol) return;
        const up = withAlpha(cssVar("--up"), 0.35);
        const down = withAlpha(cssVar("--down"), 0.35);
        const seen = new Set<number>();
        const rows = candles.filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true))).sort((a, b) => a.time - b.time);
        candle.setData(rows.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
        vol.setData(rows.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? up : down })));
        chartRef.current?.timeScale().fitContent();
    }, [candles, themeKey, decimals]);

    // Price levels (support/resistance, stop, target)
    useEffect(() => {
        const candle = candleRef.current;
        if (!candle) return;
        linesRef.current.forEach((l) => candle.removePriceLine(l));
        const colors = { up: cssVar("--up"), down: cssVar("--down"), primary: cssVar("--primary"), muted: cssVar("--muted-foreground") };
        linesRef.current = levels
            .filter((l) => Number.isFinite(l.price) && l.price > 0)
            .map((l) =>
                candle.createPriceLine({
                    price: l.price,
                    color: colors[l.tone],
                    lineWidth: 1,
                    lineStyle: l.tone === "muted" ? LineStyle.Dotted : LineStyle.Dashed,
                    axisLabelVisible: true,
                    title: l.label,
                }),
            );
    }, [levels, themeKey, candles]);

    return <div ref={ref} className="w-full" style={{ height }} />;
}
