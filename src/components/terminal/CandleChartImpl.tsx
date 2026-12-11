"use client";

import { useEffect, useRef } from "react";
import {
    createChart,
    CandlestickSeries,
    HistogramSeries,
    LineSeries,
    LineStyle,
    ColorType,
    type IChartApi,
    type ISeriesApi,
    type IPriceLine,
    type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "@/lib/market/types";
import { ema, isNum } from "@/lib/ta/indicators";
import { chartTimeFormatter, chartTickMarkFormatter } from "./chartTime";

/** CSS token used for each EMA period line. */
export const EMA_TOKEN: Record<number, string> = { 9: "--primary", 21: "--accent", 50: "--muted-foreground", 200: "--foreground" };

export interface PriceLevel {
    price: number;
    label: string;
    tone: "up" | "down" | "primary" | "muted";
}

export function cssVar(name: string): string {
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

export function withAlpha(color: string, alpha: number): string {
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
    emas = [],
}: {
    candles: Candle[];
    height: number;
    levels?: PriceLevel[];
    themeKey: string;
    decimals: number;
    /** EMA periods to draw over the candles, e.g. [9, 21, 50, 200] */
    emas?: number[];
}) {
    const ref = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
    const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
    const linesRef = useRef<IPriceLine[]>([]);
    const emaRef = useRef<ISeriesApi<"Line">[]>([]);
    const emaKey = emas.join(",");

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
            localization: { timeFormatter: chartTimeFormatter() },
            layout: {
                background: { type: ColorType.Solid, color: "transparent" },
                textColor: text,
                fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim() || "monospace",
                fontSize: 11,
                attributionLogo: false,
            },
            grid: { vertLines: { color: withAlpha(grid, 0.5) }, horzLines: { color: withAlpha(grid, 0.5) } },
            rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.22 } },
            timeScale: { borderColor: grid, timeVisible: true, secondsVisible: false, rightOffset: 4, tickMarkFormatter: chartTickMarkFormatter() },
            crosshair: { mode: 1 },
            handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
            handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
            kineticScroll: { mouse: false, touch: true },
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
            emaRef.current = [];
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
        // `height` is a dependency because the chart is re-created when it changes (phone ↔ desktop).
    }, [candles, themeKey, decimals, height]);

    // EMA overlays
    useEffect(() => {
        const chart = chartRef.current;
        if (!chart) return;
        emaRef.current.forEach((s) => chart.removeSeries(s));
        emaRef.current = [];
        const periods = emaKey ? emaKey.split(",").map(Number) : [];
        if (!periods.length || !candles.length) return;
        const seen = new Set<number>();
        const rows = candles.filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true))).sort((a, b) => a.time - b.time);
        const closes = rows.map((c) => c.close);
        for (const period of periods) {
            const values = ema(closes, period);
            const data = rows.flatMap((c, k) => (isNum(values[k]) ? [{ time: c.time as UTCTimestamp, value: values[k] }] : []));
            if (!data.length) continue;
            const series = chart.addSeries(LineSeries, {
                color: cssVar(EMA_TOKEN[period] ?? "--muted-foreground"),
                lineWidth: period >= 200 ? 2 : 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
                priceFormat: { type: "price", precision: decimals, minMove: 1 / 10 ** decimals },
            });
            series.setData(data);
            emaRef.current.push(series);
        }
    }, [candles, emaKey, themeKey, decimals, height]);

    // Price levels (support/resistance, stop, target)
    useEffect(() => {
        const candle = candleRef.current;
        if (!candle) return;
        linesRef.current.forEach((l) => candle.removePriceLine(l));
        // Stretch the price scale so every level (stop, targets) is visible, not just the candles.
        const prices = levels.map((l) => l.price).filter((v) => Number.isFinite(v) && v > 0);
        candle.applyOptions({
            autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
                const res = original();
                if (!res?.priceRange || !prices.length) return res;
                return { ...res, priceRange: { minValue: Math.min(res.priceRange.minValue, ...prices), maxValue: Math.max(res.priceRange.maxValue, ...prices) } };
            },
        });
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
    }, [levels, themeKey, candles, decimals, height]);

    return <div ref={ref} className="w-full max-w-full overflow-hidden [touch-action:none]" style={{ height }} />;
}
