"use client";

/**
 * Forecast path chart: the horizon drawn as finer candles (e.g. 4h as 16×15m), green/red by
 * each step's open→close, with a dashed ±1σ band and the model target line.
 * Loaded lazily (next/dynamic in SignalReport) so lightweight-charts stays out of the
 * initial bundle for pages that never run a signal.
 */
import { useEffect, useRef } from "react";
import { createChart, CandlestickSeries, LineSeries, LineStyle, ColorType, type UTCTimestamp } from "lightweight-charts";
import { useTheme } from "next-themes";
import type { ForecastPathInfo } from "@/lib/market/signal";
import { cssVar, withAlpha } from "@/components/terminal/CandleChartImpl";
import { chartTimeFormatter, chartTickMarkFormatter } from "@/components/terminal/chartTime";

export default function ForecastChart({ forecast, height = 248 }: { forecast: ForecastPathInfo; height?: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const { resolvedTheme } = useTheme();
    const themeKey = resolvedTheme ?? "dark";
    const candles = forecast.candles;

    useEffect(() => {
        const el = ref.current;
        if (!el || !candles.length) return;
        const text = cssVar("--muted-foreground");
        const grid = cssVar("--border");
        const up = cssVar("--up");
        const down = cssVar("--down");
        const chart = createChart(el, {
            width: el.clientWidth,
            height,
            // Axis labels in the viewer's local time (12:00 AM → 4:00 AM), not UTC.
            localization: { timeFormatter: chartTimeFormatter() },
            layout: {
                background: { type: ColorType.Solid, color: "transparent" },
                textColor: text,
                fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--font-plex-mono").trim() || "monospace",
                fontSize: 11,
                attributionLogo: false,
            },
            grid: { vertLines: { color: withAlpha(grid, 0.5) }, horzLines: { color: withAlpha(grid, 0.5) } },
            rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.12, bottom: 0.12 } },
            timeScale: { borderColor: grid, timeVisible: true, secondsVisible: false, rightOffset: 6, fixLeftEdge: true, fixRightEdge: false, tickMarkFormatter: chartTickMarkFormatter() },
            handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
            handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
            kineticScroll: { mouse: false, touch: true },
        });

        const decimals = forecast.anchorPrice >= 100 ? 2 : forecast.anchorPrice >= 1 ? 3 : forecast.anchorPrice >= 0.01 ? 5 : 8;
        const priceFormat = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };
        const sorted = [...candles].sort((a, b) => a.time - b.time);

        // ±1σ band (dashed edges) + soft fill between them via an area under the upper edge.
        const bandHigh = chart.addSeries(LineSeries, {
            color: withAlpha(cssVar("--muted-foreground"), 0.75),
            lineStyle: LineStyle.Dashed,
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
            priceFormat,
        });
        bandHigh.setData(sorted.map((c) => ({ time: c.time as UTCTimestamp, value: c.bandHigh })));
        const bandLow = chart.addSeries(LineSeries, {
            color: withAlpha(cssVar("--muted-foreground"), 0.75),
            lineStyle: LineStyle.Dashed,
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
            priceFormat,
        });
        bandLow.setData(sorted.map((c) => ({ time: c.time as UTCTimestamp, value: c.bandLow })));
        // Expected close path (thin line through the forecast closes).
        const path = chart.addSeries(LineSeries, {
            color: withAlpha(cssVar("--primary"), 0.85),
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
            priceFormat,
        });
        path.setData(sorted.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));

        // Keep the ±1σ band + expected path out of autoscale: with only ~16 forecast
        // candles the band otherwise stretches the price scale so far that the
        // candles shrink to a thin strip in the middle (see screenshot reports).
        bandHigh.applyOptions({ autoscaleInfoProvider: () => null });
        bandLow.applyOptions({ autoscaleInfoProvider: () => null });
        path.applyOptions({ autoscaleInfoProvider: () => null });

        const candle = chart.addSeries(CandlestickSeries, {
            upColor: up,
            downColor: down,
            borderVisible: false,
            wickUpColor: up,
            wickDownColor: down,
            priceFormat,
        });
        candle.setData(sorted.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
        candle.createPriceLine({ price: forecast.targetPrice, color: cssVar("--primary"), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Target" });
        candle.createPriceLine({ price: forecast.anchorPrice, color: cssVar("--muted-foreground"), lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: "Now" });

        chart.timeScale().fitContent();
        const ro = new ResizeObserver(([entry]) => chart.applyOptions({ width: Math.floor(entry.contentRect.width) }));
        ro.observe(el);
        return () => {
            ro.disconnect();
            chart.remove();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [forecast, themeKey, height]);

    if (!candles.length) return null;
    const green = candles.filter((c) => c.close >= c.open).length;
    return (
        <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px] bg-up" /> {green} up
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-[2px] bg-down" /> {candles.length - green} down
                </span>
                <span>dashed = ±1σ band</span>
                <span>solid = expected path</span>
                <span>target line = model target</span>
            </div>
            <div ref={ref} className="w-full max-w-full touch-none overflow-hidden" style={{ height }} aria-label={`Forecast ${forecast.steps} ${forecast.step} candles`} />
        </div>
    );
}
