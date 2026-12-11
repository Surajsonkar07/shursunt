/**
 * PRO TRADING PREDICTION ENGINE v3.0
 * 8-Signal Confluence | Sentiment Analysis | Volume Profile
 * Regime Filter | Win-Rate Feedback | ATR Risk Management
 */
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import YahooFinance from 'yahoo-finance2';

const yf = new YahooFinance();

// Import Real ML models
import { extractFeatures, type MarketData as MLMarketData, type TechnicalFeatures } from '@/lib/ml/features';
import { advancedEnsemblePrediction, trainGradientBoosting, predictGradientBoosting } from '@/lib/ml/gradient-boost';
import { sequencePrediction, multiHorizonPrediction, detectPatterns, asyncSequencePrediction } from '@/lib/ml/lstm-predictor';
import { classifyChartPattern, type PatternCNNResult } from '@/lib/ml/pattern-cnn';
import { fetchSentiment } from '@/lib/sentiment';
import { analyzeVolume } from '@/lib/volumeProfile';
import { fetchWinRate } from '@/lib/outcomeTracker';
import { enginePredict, pingEngine } from '@/lib/market/engine';
import { getCandles, dropFormingCandle } from '@/lib/market/candles';
import { fetchAutoForecastStep, buildForecastFromStep } from '@/lib/market/forecastService';
import { analyzeSupportLines } from '@/lib/ml/supportResistance';
import { runSignalsBacktest, calibrateConfidence, type SignalsBacktest } from '@/lib/ml/backtest';
import { runExpertDesk, EXPERT_TIMEFRAMES } from '@/lib/market/expertDesk';
import { checkRateLimit, clientKey } from '@/lib/requestLimit';
import { makeVote, tallyVotes, type ModelVote } from '@/lib/ml/confluence';
import { evaluateDaytraderChecks, DAYTRADER_MIN_STOP_ATR } from '@/lib/ml/daytraderChecks';

export const maxDuration = 60;

// ============================================
// CONFIG & CACHE
// ============================================

const INDIAN_API_KEY = process.env.INDIAN_API_KEY || "";

declare global {
    var modelCache: Map<string, any>;
    var priceCache: Map<string, { data: any, timestamp: number }>;
}

if (!global.modelCache) global.modelCache = new Map<string, any>();
if (!global.priceCache) global.priceCache = new Map<string, { data: any, timestamp: number }>();

const priceCache = global.priceCache;
const CACHE_DURATION = 30 * 1000;

// ============================================
// TECHNICAL INDICATORS (used for route-level calculations)
// ============================================

function calculateEMA(data: number[], period: number): number[] {
    const result: number[] = [];
    if (data.length === 0) return result;
    const k = 2 / (period + 1);
    let ema = data[0];
    for (let i = 1; i < data.length; i++) {
        ema = data[i] * k + ema * (1 - k);
        result.push(ema);
    }
    return result;
}

function calculateRSI(data: number[], period: number = 14): number[] {
    const result: number[] = [];
    if (data.length <= period) return result;
    const gains: number[] = [];
    const losses: number[] = [];
    for (let i = 1; i < data.length; i++) {
        const change = data[i] - data[i - 1];
        gains.push(change > 0 ? change : 0);
        losses.push(change < 0 ? -change : 0);
    }
    let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < gains.length; i++) {
        avgGain = (avgGain * (period - 1) + gains[i]) / period;
        avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        result.push(100 - (100 / (1 + rs)));
    }
    return result;
}

function calculateVolatility(data: number[], period: number = 20): number[] {
    const result: number[] = [];
    if (data.length <= period) return result;
    const returns: number[] = [];
    for (let i = 1; i < data.length; i++) returns.push(Math.log(data[i] / data[i - 1]));
    for (let i = period; i < returns.length; i++) {
        const slice = returns.slice(i - period, i);
        const mean = slice.reduce((a, b) => a + b, 0) / period;
        const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
        result.push(Math.sqrt(variance) * 100);
    }
    return result;
}

function calculateATR(highData: number[], lowData: number[], closeData: number[], period: number = 14): number[] {
    const result: number[] = [];
    if (highData.length <= period) return result;
    const trueRanges: number[] = [];
    for (let i = 1; i < highData.length; i++) {
        const tr = Math.max(highData[i] - lowData[i], Math.abs(highData[i] - closeData[i - 1]), Math.abs(lowData[i] - closeData[i - 1]));
        trueRanges.push(tr);
    }
    let atr = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < trueRanges.length; i++) {
        atr = (atr * (period - 1) + trueRanges[i]) / period;
        if (i >= period - 1) result.push(atr);
    }
    return result;
}

// ============================================
// PYTHON AI ENGINE (OpenCV Visual Analysis)
// ============================================

async function fetchPythonAIPrediction(symbol: string, timeframe: string): Promise<{ direction: number, confidence: number, patterns: string[] } | null> {
    // The Python engine is optional: if it is offline or slow we blend without it.
    const { online } = await pingEngine(1200);
    if (!online) return null;
    const { result, error } = await enginePredict(symbol, timeframe, Number(process.env.AI_ENGINE_BLEND_TIMEOUT_MS || 25000));
    if (!result) {
        console.warn(`[API] Python engine skipped for ${symbol}: ${error}`);
        return null;
    }
    const direction = result.prediction === 'Buy' ? 1 : result.prediction === 'Sell' ? -1 : 0;
    return { direction, confidence: result.confidence * 100, patterns: result.visual_patterns || [] };
}

// ============================================
// DATA FETCHING — 400+ Candles
// ============================================

async function fetchStockData(symbol: string, timeframe: string = '1d', expectedPrice?: number): Promise<{ close: number[]; high: number[]; low: number[]; volume: number[]; open: number[] } | null> {
    const cacheKey = `stock_${symbol}_${timeframe}`;
    const cached = priceCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < CACHE_DURATION)) return cached.data as any;

    try {
        const set = await getCandles(symbol, 'stock', timeframe);
        // Closed bars only: indicators on the still-forming candle flicker tick by tick.
        const closedSet = dropFormingCandle(set.candles, timeframe, 'stock');
        const bars = closedSet.length >= 60 ? closedSet : set.candles;
        if (bars.length >= 60) {
            const result = {
                close: bars.map((c) => c.close),
                high: bars.map((c) => c.high),
                low: bars.map((c) => c.low),
                volume: bars.map((c) => c.volume),
                open: bars.map((c) => c.open),
            };
            priceCache.set(cacheKey, { data: result, timestamp: Date.now() });
            return result;
        }
    } catch (error) {
        console.warn(`[API] Multi-timeframe stock candle fetch failed for ${symbol} (${timeframe}):`, error);
    }

    if (INDIAN_API_KEY) {
        try {
            console.log(`[API] Trying Indian Stock API for symbol: ${symbol}`);
            const url = `https://stock.indianapi.in/historical_data?stock_name=${symbol.toUpperCase()}&period=1m&filter=default`;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);

            const res = await fetch(url, {
                headers: { "X-Api-Key": INDIAN_API_KEY },
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (res.ok) {
                const data = await res.json();
                const priceDataset = data.datasets?.find((d: any) => d.metric === "Price");
                if (priceDataset && priceDataset.values && priceDataset.values.length > 50) {
                    const close = priceDataset.values.map((v: any) => Number(v[1]));
                    const high = close.map((p: number) => p * 1.005);
                    const low = close.map((p: number) => p * 0.995);
                    const open = close.map((p: number, i: number) => i > 0 ? close[i - 1] : p);
                    const volume = close.map(() => 100000);
                    const result = { close, high, low, volume, open };
                    priceCache.set(cacheKey, { data: result, timestamp: Date.now() });
                    return result;
                }
            }
        } catch (error) {
            console.error(`[API] Indian API error for ${symbol}:`, error);
        }
    }

    // Honest fallback: honour the requested timeframe (the old code fetched 1d bars for
    // every horizon, silently changing what the prediction meant). Yahoo has no 4h
    // interval, so 4h/8h/12h aggregate hourly bars; anything else maps directly.
    const YAHOO_FALLBACK: Record<string, { interval: '5m' | '15m' | '30m' | '1h' | '1d' | '1wk'; days: number; agg: number }> = {
        '5m': { interval: '5m', days: 60, agg: 1 },
        '15m': { interval: '15m', days: 90, agg: 1 },
        '30m': { interval: '30m', days: 120, agg: 1 },
        '1h': { interval: '1h', days: 365, agg: 1 },
        '4h': { interval: '1h', days: 365, agg: 4 },
        '8h': { interval: '1h', days: 365, agg: 8 },
        '12h': { interval: '1h', days: 365, agg: 12 },
        '1d': { interval: '1d', days: 730, agg: 1 },
        '1w': { interval: '1wk', days: 365 * 5, agg: 1 },
    };
    const fb = YAHOO_FALLBACK[timeframe] ?? YAHOO_FALLBACK['1d'];
    const symbolsToTry = [`${symbol.toUpperCase()}.NS`, `${symbol.toUpperCase()}.BO`, symbol.toUpperCase()];
    for (const s of symbolsToTry) {
        try {
            console.log(`[API] Trying Yahoo Finance for symbol: ${s} (${timeframe} via ${fb.interval})`);
            const endDate = new Date();
            const startDate = new Date(endDate.getTime() - fb.days * 86400_000);
            // Use chart() — historical() API was removed by Yahoo
            const chartData = await yf.chart(s, { period1: startDate, period2: endDate, interval: fb.interval });
            const quotes = (chartData?.quotes || []).filter((d) => d.close != null && d.high != null && d.low != null && d.volume != null);
            if (quotes.length > 50) {
                type Bar = { time: number; open: number; high: number; low: number; close: number; volume: number };
                let bars: Bar[] = quotes.map((d) => ({
                    time: Math.floor(new Date(d.date).getTime() / 1000),
                    open: d.open ?? d.close!, high: d.high!, low: d.low!, close: d.close!, volume: d.volume!,
                }));
                if (fb.agg > 1) {
                    const out: Bar[] = [];
                    for (let i = 0; i < bars.length; i += fb.agg) {
                        const chunk = bars.slice(i, i + fb.agg);
                        if (!chunk.length) continue;
                        out.push({
                            time: chunk[0].time, open: chunk[0].open,
                            high: Math.max(...chunk.map((c) => c.high)), low: Math.min(...chunk.map((c) => c.low)),
                            close: chunk[chunk.length - 1].close, volume: chunk.reduce((sum, c) => sum + c.volume, 0),
                        });
                    }
                    bars = out;
                }
                const closedBars = dropFormingCandle(bars, timeframe, 'stock');
                if (closedBars.length > 50) bars = closedBars;
                if (bars.length > 50) {
                    console.log(`[API] Yahoo chart() OK for ${s}: ${bars.length} bars`);
                    return {
                        close: bars.map((c) => c.close), high: bars.map((c) => c.high), low: bars.map((c) => c.low),
                        volume: bars.map((c) => c.volume), open: bars.map((c) => c.open),
                    };
                }
            }
        } catch (error) {
            console.error(`[API] Yahoo error for ${s}:`, (error as Error).message);
        }
    }
    return null;
}

async function fetchCryptoData(symbol: string, timeframe: string, expectedPrice?: number): Promise<{ close: number[]; high: number[]; low: number[]; volume: number[]; open: number[] } | null> {
    const symbolMap: Record<string, string> = { 'bitcoin': 'BTC', 'btc': 'BTC', 'ethereum': 'ETH', 'eth': 'ETH', 'solana': 'SOL', 'sol': 'SOL', 'dogecoin': 'DOGE', 'doge': 'DOGE', 'ripple': 'XRP', 'xrp': 'XRP', 'cardano': 'ADA', 'polkadot': 'DOT', 'chainlink': 'LINK', 'polygon': 'MATIC' };
    const baseSymbol = expectedPrice ? symbol : (symbolMap[symbol.toLowerCase()] || symbol.toUpperCase());
    const cleanBase = baseSymbol.replace(/USDT$/i, '').toUpperCase();

    const cacheKey = `crypto_${symbol}_${timeframe}`;
    const cached = priceCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < CACHE_DURATION)) return cached.data as any;

    // Shared candle layer (Binance → Yahoo) at the *requested* timeframe, closed bars only.
    // The old direct-Binance fetch had no timeout, and its Yahoo fallback silently used 1d
    // bars for every horizon. getCandles also aggregates Yahoo hourly bars for 4h/8h/12h.
    try {
        const set = await getCandles(cleanBase, 'crypto', timeframe || '4h');
        const closedSet = dropFormingCandle(set.candles, timeframe || '4h', 'crypto');
        const bars = closedSet.length >= 60 ? closedSet : set.candles;
        if (bars.length >= 60) {
            const result = {
                close: bars.map((c) => c.close),
                high: bars.map((c) => c.high),
                low: bars.map((c) => c.low),
                volume: bars.map((c) => c.volume),
                open: bars.map((c) => c.open),
            };
            priceCache.set(cacheKey, { data: result, timestamp: Date.now() });
            return result;
        }
        console.warn(`[API] Crypto candles for ${cleanBase} (${timeframe}): only ${bars.length} bars via ${set.source}`);
    } catch (e) {
        console.warn(`[API] Crypto candle fetch failed for ${cleanBase}:`, e);
    }
    return null;
}

// ============================================
// MULTI-TIMEFRAME CONFLUENCE ANALYZER
// ============================================

async function getMultiTimeframeSignal(
    asset: string,
    assetType: 'stock' | 'crypto',
    primaryTimeframe: string
): Promise<{ mtfAgreement: boolean; dailyBias: number; dailyConfidence: number } | null> {
    // Only perform multi-timeframe analysis if the primary timeframe is NOT daily/weekly
    if (primaryTimeframe === '1d' || primaryTimeframe === '1w') return null;

    try {
        const dailyData = assetType === 'crypto' ? await fetchCryptoData(asset, '1d') : await fetchStockData(asset, '1d');
        if (!dailyData || dailyData.close.length < 100) return null;

        const dailyFeatures = extractFeatures({
            close: dailyData.close,
            high: dailyData.high,
            low: dailyData.low,
            volume: dailyData.volume,
            open: dailyData.open
        });

        const dailyEnsemble = advancedEnsemblePrediction(dailyFeatures, '1d');

        return {
            mtfAgreement: true,
            dailyBias: dailyEnsemble.direction,
            dailyConfidence: dailyEnsemble.confidence
        };
    } catch (e) {
        console.warn('[API] MTF analysis failed:', e);
        return null;
    }
}

// ============================================
// SUPPORT / RESISTANCE LINE ANALYZER (moved to lib/ml/supportResistance.ts — shared with backtest)
// ============================================

// ============================================
// RISK-REWARD CALCULATOR
// ============================================

function calculateRiskReward(
    currentPrice: number,
    signal: string,
    features: TechnicalFeatures,
    atr: number
): { stopLoss: number; takeProfit: number; riskRewardRatio: number } {
    // Use ATR-based stops with S/R levels
    const atrMultiplier = 1.5;
    const tpMultiplier = 3.0; // Minimum 2:1 R:R target

    let stopLoss: number, takeProfit: number;

    if (signal === 'BUY') {
        // Stop below support or 1.5 ATR below entry, whichever is tighter
        const atrStop = currentPrice - atr * atrMultiplier;
        const srStop = features.nearest_support * 0.998; // Slightly below support
        stopLoss = Math.max(atrStop, srStop); // Use tighter stop

        // Take profit at resistance or 3 ATR above entry
        const atrTP = currentPrice + atr * tpMultiplier;
        const srTP = features.nearest_resistance * 0.998;
        takeProfit = Math.min(atrTP, srTP > currentPrice ? srTP : atrTP);
    } else if (signal === 'SELL') {
        // Stop above resistance or 1.5 ATR above entry
        const atrStop = currentPrice + atr * atrMultiplier;
        const srStop = features.nearest_resistance * 1.002;
        stopLoss = Math.min(atrStop, srStop);

        // Take profit at support or 3 ATR below entry
        const atrTP = currentPrice - atr * tpMultiplier;
        const srTP = features.nearest_support * 1.002;
        takeProfit = Math.max(atrTP, srTP < currentPrice ? srTP : atrTP);
    } else {
        stopLoss = currentPrice;
        takeProfit = currentPrice;
    }

    // DayTrader gate (trader-exit): a stop tighter than 0.75xATR sits inside normal
    // wiggle/spread and gets stopped out by noise. Widen it to the floor first;
    // R:R below is then recomputed honestly (and may now fail the 1.5 floor).
    if (atr > 0 && signal === 'BUY') stopLoss = Math.min(stopLoss, currentPrice - atr * DAYTRADER_MIN_STOP_ATR);
    else if (atr > 0 && signal === 'SELL') stopLoss = Math.max(stopLoss, currentPrice + atr * DAYTRADER_MIN_STOP_ATR);

    const risk = Math.abs(currentPrice - stopLoss);
    const reward = Math.abs(takeProfit - currentPrice);
    const riskRewardRatio = risk > 0 ? reward / risk : 0;

    return { stopLoss, takeProfit, riskRewardRatio };
}

// ============================================
// MAIN PREDICTION ENGINE v2.0
// ============================================

export async function generatePrediction(asset: string, assetType: 'stock' | 'crypto', timeframe: string = '4h', providedPrice?: number): Promise<any> {
    try {
        const assetSymbol = assetType === 'crypto' ? asset.replace(/USDT$/i, '').toUpperCase() : asset.toUpperCase();
        console.log(`[PredictV2] Starting prediction for ${assetSymbol} (${assetType}) @ ${timeframe}`);

        // --- 1. CONCURRENT DATA FETCHING (400 candles) ---
        const marketPromise = assetType === 'stock'
            ? fetchStockData(assetSymbol, timeframe, providedPrice)
            : fetchCryptoData(assetSymbol, timeframe, providedPrice);

        const pythonAIPromise = assetType === 'crypto'
            ? fetchPythonAIPrediction(`${assetSymbol}/USDT`, timeframe)
            : Promise.resolve(null);

        const mtfPromise = getMultiTimeframeSignal(assetSymbol, assetType, timeframe);

        // Forecast step candles (e.g. 15m bars for a 4h horizon) — fetched in parallel, built later.
        const forecastStepPromise = fetchAutoForecastStep(assetSymbol, assetType, timeframe).catch(() => ({
            plan: null,
            candles: [] as Awaited<ReturnType<typeof getCandles>>['candles'],
        }));

        // Trader-desk verdict in parallel (second engine) — used only for the agreement flag.
        const expertTf = (EXPERT_TIMEFRAMES as readonly string[]).includes(timeframe) ? timeframe : (assetType === 'stock' ? '1d' : '4h');
        const expertPromise = runExpertDesk(assetSymbol, assetType, expertTf as typeof EXPERT_TIMEFRAMES[number]).catch(() => null);

        const [marketData, pythonAI, mtfResult] = await Promise.all([marketPromise, pythonAIPromise, mtfPromise]);

        // Settle the expert desk with a hard budget so it can never stall the signal.
        const expertResp = await Promise.race([
            expertPromise,
            new Promise<null>((res) => setTimeout(() => res(null), 9000)),
        ]);
        const expertSummary = expertResp?.analysis
            ? { verdict: expertResp.analysis.verdict, score: expertResp.analysis.score, techScore: expertResp.analysis.techScore, confidence: expertResp.analysis.confidence }
            : null;
        const expertSide: string | null = expertSummary ? (expertSummary.verdict.includes('BUY') ? 'BUY' : expertSummary.verdict.includes('SELL') ? 'SELL' : 'HOLD') : null;
        const enginesAgreeWith = (sig: string): boolean | null => {
            if (!expertSide) return null;
            if (sig === expertSide) return true;
            if (sig === 'HOLD' || expertSide === 'HOLD') return null; // one engine abstains — neither agreement nor conflict
            return false;
        };

        if (!marketData || marketData.close.length < 60) {
            return { success: false, error: `Insufficient data for ${asset}. Need 60+ candles, got ${marketData?.close.length || 0}.`, asset };
        }

        const { close, high, low, volume, open } = marketData;
        const currentPrice = close[close.length - 1];

        console.log(`[PredictV3] Got ${close.length} candles for ${assetSymbol}. Price: ${currentPrice}`);

        // --- 2. EXTRACT ALL FEATURES (30+ indicators) ---
        const features = extractFeatures({ close, high, low, volume, open });

        // --- 2b. WALK-FORWARD BACKTEST of the deterministic core on this instrument's closed bars ---
        // Also learns model weights on the first half and only trusts them if they beat the
        // fixed weights on the untouched second half (see lib/ml/backtest.ts).
        let backtest: Omit<SignalsBacktest, 'evaluations'> | null = null;
        let backtestUnavailable: string | undefined;
        try {
            const bt = runSignalsBacktest({ close, high, low, volume, open }, timeframe, assetType);
            if (bt) {
                const { evaluations: _evals, ...summary } = bt;
                backtest = summary;
            } else {
                backtestUnavailable = `Only ${close.length} closed ${timeframe} candles — at least 92 are needed for the walk-forward check.`;
            }
        } catch (e) {
            backtestUnavailable = `Walk-forward check failed: ${(e as Error).message}`;
        }
        const coreWeights = backtest?.weightLearning.applied
            ? backtest.weightLearning.learnedWeights
            : { technical_ensemble: 0.2, sequence: 0.15, support_resistance: 0.15, volume_profile: 0.13 };
        if (backtest?.weightLearning.applied) {
            console.log(`[PredictV3] Learned core weights applied for ${assetSymbol}: ${JSON.stringify(backtest.weightLearning.factors)} (second-half hit ${backtest.weightLearning.secondHalf.learned.hitRate?.toFixed(0)}% vs fixed ${backtest.weightLearning.secondHalf.fixed.hitRate?.toFixed(0)}%)`);
        }
        // Trust warnings from measured history (informational; never silently flips the signal).
        const backtestWarningsFor = (sig: string): string[] => {
            if (!backtest) return [];
            const out: string[] = [];
            const regimeKey = features.adx > 25 ? 'trending' : features.adx < 20 ? 'choppy' : 'ranging';
            const rs = backtest.regimeStats[regimeKey];
            if (rs.signals >= 30 && rs.hitRate != null && rs.hitRate < 45) {
                out.push(`History warning: in ${regimeKey} conditions (ADX ${features.adx.toFixed(0)}) the core models hit only ${Math.round(rs.hitRate)}% on this chart (n=${rs.signals}) — lower reliability right now.`);
            }
            if (sig !== 'HOLD') {
                const st = sig === 'BUY' ? backtest.buy : backtest.sell;
                const base = sig === 'BUY' ? backtest.baselineUpRate : backtest.baselineUpRate != null ? 100 - backtest.baselineUpRate : null;
                if (st.signals >= 40 && st.hitRate != null && base != null && st.hitRate < base - 5) {
                    out.push(`History warning: ${sig} signals on this chart historically hit ${Math.round(st.hitRate)}%, below the ${Math.round(base)}% baseline (n=${st.signals}) — treat this ${sig} with extra caution.`);
                }
            }
            return out;
        };

        // --- 2c. DATA-QUALITY FLAGS (informational guardrails, shown in the report) ---
        const dataFlags: string[] = [];
        {
            const atrArrNow = calculateATR(high, low, close, 14);
            const latestAtrNow = atrArrNow.length ? atrArrNow[atrArrNow.length - 1] : currentPrice * 0.02;
            const atrPctNow = currentPrice > 0 ? latestAtrNow / currentPrice : 0; // fraction, e.g. 0.01 = 1%
            const lastOpen = open[open.length - 1];
            const prevClose = close[close.length - 2];
            if (prevClose > 0 && lastOpen > 0) {
                const gapPct = Math.abs(lastOpen / prevClose - 1) * 100;
                if (gapPct > Math.max(2, atrPctNow * 250)) {
                    dataFlags.push(`Gap bar: last candle opened ${gapPct.toFixed(1)}% away from the previous close — treat the signal with extra caution.`);
                }
            }
            const recentVol = volume.slice(-100);
            const zeroVol = recentVol.filter((v) => !(v > 0)).length;
            if (recentVol.length >= 50 && zeroVol / recentVol.length > 0.1) {
                dataFlags.push(`Thin/missing volume on ${(zeroVol / recentVol.length * 100).toFixed(0)}% of the last 100 bars — volume-based votes are unreliable here.`);
            }
            const recentRange = high.slice(-100).filter((h, idx) => h === low[low.length - Math.min(100, low.length) + idx]).length;
            if (recentRange > 20) {
                dataFlags.push(`Many flat (high = low) bars recently — possible stale feed; check the chart before acting.`);
            }
        }

        // --- 3. ROUTE-LEVEL INDICATORS ---
        const emaFast = calculateEMA(close, 12);
        const emaSlow = calculateEMA(close, 50);
        const volatility = calculateVolatility(close, 20);
        const atr = calculateATR(high, low, close, 14);
        const returns: number[] = [];
        for (let i = 1; i < close.length; i++) returns.push(Math.log(close[i] / close[i - 1]));
        const latestATRVal = atr.length > 0 ? atr[atr.length - 1] : currentPrice * 0.02;

        // --- REGIME FILTER: Don't trade choppy markets ---
        const isChoppy = features.adx < 20;
        const regime = features.adx > 25 ? 'TRENDING' : isChoppy ? 'CHOPPY' : 'RANGING';

        // --- 4. RUN ALL ML MODELS (concurrently where possible) ---

        // 4a. Technical Ensemble
        const ensembleResult = advancedEnsemblePrediction(features, timeframe);

        // 4b. Random Forest
        const rfModel = trainGradientBoosting(features, 30, 0.1, { close, high, low, volume, open });
        const rfPrediction = predictGradientBoosting(rfModel, features);

        // 4c. LSTM Sequence Prediction
        const lstmResult = sequencePrediction(close, { close, high, low, volume, open });

        // 4d. Chart Pattern CNN
        let cnnResult: PatternCNNResult | null = null;
        try {
            cnnResult = await classifyChartPattern(open, high, low, close);
        } catch (e) {
            console.warn('[PredictV3] CNN skipped:', e);
        }

        // 4e. Structural Pattern Detection
        const structuralPatterns = detectPatterns(close, high, low);

        // 4f. Support/Resistance Line Analysis
        const srAnalysis = analyzeSupportLines(close, high, low, latestATRVal);

        // 4g. Volume Profile & OBV Divergence
        const volumeAnalysis = analyzeVolume(close, high, low, volume, srAnalysis.supportLevel, latestATRVal);

        // 4h. Sentiment + Win-Rate (with 3s hard timeout so network issues never stall the prediction)
        const withTimeout = <T>(promise: Promise<T>, fallback: T, ms = 3000): Promise<T> =>
            Promise.race([promise, new Promise<T>(res => setTimeout(() => res(fallback), ms))]);

        const [sentimentResult, winRateResult] = await Promise.all([
            withTimeout(fetchSentiment(assetSymbol, assetType), { score: 0, confidence: 30, label: 'NEUTRAL' as const, source: 'timeout', articleCount: 0 }),
            withTimeout(fetchWinRate(assetSymbol, assetType), { winRate: 0.5, sampleSize: 0, correctionFactor: 0 })
        ]);

        console.log(`[PredictV3] Sentiment: ${sentimentResult.label}(${sentimentResult.confidence.toFixed(0)}%) | Volume: ${volumeAnalysis.signal} | SR: ${srAnalysis.srSignal} | WinRate: ${(winRateResult.winRate * 100).toFixed(0)}%(n=${winRateResult.sampleSize}) | Regime: ${regime}`);

        // --- 5. OCTET CONFLUENCE ENGINE (8 signals) ---
        // Weight allocation:
        // Technical Ensemble:   20%
        // Random Forest ML:     17%
        // LSTM Sequence:        15%
        // Support/Resistance:   15%
        // Volume Profile/OBV:   13%
        // Sentiment:            10%
        // Visual/CNN:            7%
        // Candlestick Patterns:  3%

        // One vote per model, and only when its lean is meaningful (see lib/ml/confluence).
        const cnnUsable = Boolean(cnnResult && cnnResult.pattern !== 'ERROR' && cnnResult.pattern !== 'INSUFFICIENT_DATA');
        const modelVotes: ModelVote[] = [
            makeVote('technical_ensemble', 'Technical ensemble', ensembleResult.direction, ensembleResult.confidence),
            makeVote('random_forest', 'Gradient-boosted trees', rfPrediction.prediction, rfPrediction.confidence),
            makeVote('lstm', 'Sequence model', lstmResult.prediction, lstmResult.confidence, 'Momentum-sequence heuristic — the TensorFlow LSTM is not trained on this route'),
            makeVote('support_resistance', 'Support / resistance', srAnalysis.direction, srAnalysis.confidence, srAnalysis.detail),
            makeVote('volume_profile', 'Volume profile', volumeAnalysis.direction, volumeAnalysis.confidence, volumeAnalysis.detail),
            makeVote('sentiment', 'News sentiment', sentimentResult.score, sentimentResult.confidence),
            ...(cnnUsable && cnnResult ? [makeVote('cnn_pattern', 'Chart-pattern CNN', cnnResult.bullishSignal, cnnResult.confidence, cnnResult.pattern)] : []),
            ...(pythonAI ? [makeVote('python_visual', 'Python engine (OpenCV/LSTM/XGB)', pythonAI.direction, pythonAI.confidence)] : []),
        ];

        // Weighted direction (core weights may be the split-half learned ones — see 2b)
        let totalDirection =
            ensembleResult.direction   * coreWeights.technical_ensemble +
            rfPrediction.prediction    * 0.17 +
            lstmResult.prediction      * coreWeights.sequence +
            srAnalysis.direction       * coreWeights.support_resistance +
            volumeAnalysis.direction   * coreWeights.volume_profile +
            sentimentResult.score      * 0.10;

        if (cnnResult && cnnResult.pattern !== 'ERROR' && cnnResult.pattern !== 'INSUFFICIENT_DATA') {
            totalDirection += cnnResult.bullishSignal * 0.07;
        } else if (pythonAI) {
            totalDirection += pythonAI.direction * 0.07;
        } else {
            totalDirection += ensembleResult.direction * 0.07;
        }

        const candleSignal = features.candlestick_bullish_score - features.candlestick_bearish_score;
        totalDirection += Math.tanh(candleSignal) * 0.03;

        // Weighted confidence
        let totalConf =
            ensembleResult.confidence              * coreWeights.technical_ensemble +
            rfPrediction.confidence                * 0.17 +
            lstmResult.confidence                  * coreWeights.sequence +
            srAnalysis.confidence                  * coreWeights.support_resistance +
            volumeAnalysis.confidence              * coreWeights.volume_profile +
            sentimentResult.confidence             * 0.10 +
            (cnnResult ? cnnResult.confidence : 50)* 0.07 +
            (pythonAI ? pythonAI.confidence : 50)  * 0.03;

        // --- 6. CONFLUENCE: how many models actually agree with the overall direction ---
        const tally = tallyVotes(modelVotes, totalDirection);
        const confluenceLevel: string = tally.level;
        let agreementBonus = tally.bonus;

        // S/R Bounce/Breakdown event bonus
        if (srAnalysis.srSignal === 'BOUNCE' || srAnalysis.srSignal === 'BREAKDOWN') agreementBonus += 10;
        else if (srAnalysis.srSignal === 'NEAR_SUPPORT' || srAnalysis.srSignal === 'NEAR_RESISTANCE') agreementBonus += 4;

        // Volume spike at support is a very powerful signal
        if (volumeAnalysis.signal === 'VOLUME_SPIKE_SUPPORT') agreementBonus += 12;
        else if (volumeAnalysis.signal === 'OBV_BULL_DIVERGENCE' || volumeAnalysis.signal === 'OBV_BEAR_DIVERGENCE') agreementBonus += 8;

        // Sentiment bonus (strong sentiment in signal direction)
        if (Math.abs(sentimentResult.score) > 0.5 && Math.sign(sentimentResult.score) === Math.sign(totalDirection)) agreementBonus += 6;

        // --- 7. MULTI-TIMEFRAME VALIDATION ---
        let mtfStatus = 'N/A';
        if (mtfResult) {
            const primaryDir = Math.sign(totalDirection);
            if (primaryDir === mtfResult.dailyBias && mtfResult.dailyBias !== 0) {
                mtfStatus = 'CONFIRMED';
                agreementBonus += 8;
                totalConf += 5;
            } else if (mtfResult.dailyBias !== 0 && primaryDir !== 0 && primaryDir !== mtfResult.dailyBias) {
                mtfStatus = 'CONFLICTING';
                agreementBonus -= 5;
                totalConf *= 0.85; // Reduce confidence when MTF conflicts
            } else {
                mtfStatus = 'NEUTRAL';
            }
        }

        // Apply win-rate correction from historical data
        if (winRateResult.sampleSize >= 5) {
            agreementBonus += winRateResult.correctionFactor;
            console.log(`[PredictV3] Win-rate correction: ${winRateResult.correctionFactor > 0 ? '+' : ''}${winRateResult.correctionFactor} (${(winRateResult.winRate * 100).toFixed(0)}% from ${winRateResult.sampleSize} past predictions)`);
        }

        const finalConfidence = Math.min(92, Math.max(30, totalConf + agreementBonus));

        // Calibrated core confidence: current core confidence (fixed-weight scale, matching
        // the backtest buckets) mapped to its historically realised hit rate on this chart.
        const currentCoreConf =
            (ensembleResult.confidence * 0.2 + lstmResult.confidence * 0.15 + srAnalysis.confidence * 0.15 + volumeAnalysis.confidence * 0.13) / 0.63;
        const coreConfidenceCalibrated = backtest ? calibrateConfidence(currentCoreConf, backtest.calibration) : null;

        // --- 8. SIGNAL DECISION ---
        let signal = 'HOLD';
        const isShortTerm = ['5m', '15m', '30m', '1h', '4h', '8h', '12h'].includes(timeframe);
        const dirThreshold = isShortTerm ? 0.02 : 0.04;
        const confThreshold = isShortTerm ? 48 : 55;

        // *** REGIME FILTER: Force HOLD in choppy markets unless very strong signal ***
        if (isChoppy && confluenceLevel !== 'OCTET' && confluenceLevel !== 'SEXTET') {
            console.log(`[PredictV3] REGIME FILTER: Market is CHOPPY (ADX=${features.adx.toFixed(1)}) — forcing HOLD to avoid bad trade`);
            const daytraderHold = evaluateDaytraderChecks({ side: 'HOLD', entryPrice: currentPrice, stopLoss: currentPrice, takeProfit: currentPrice, atr: latestATRVal, assetType, timeframe, now: new Date() });
            const { forecast: choppyForecast, unavailable: choppyUnavailable } = buildForecastFromStep(timeframe, await forecastStepPromise, currentPrice, finalConfidence);
            return {
                success: true, asset, type: assetType, timeframe,
                current_price: currentPrice, predicted_price: currentPrice,
                prediction_change_percent: 0, signal: 'HOLD',
                confidence: finalConfidence, stop_loss: currentPrice, take_profit: currentPrice,
                risk_reward_ratio: 0, market_regime: regime,
                prediction_time: new Date().toISOString(), predicted_time: new Date().toISOString(),
                confluence: confluenceLevel, mtf_status: 'N/A',
                regime_filter: 'BLOCKED_CHOPPY',
                daytrader: daytraderHold,
                sentiment: { label: sentimentResult.label, score: sentimentResult.score, source: sentimentResult.source },
                volume_signal: volumeAnalysis.signal,
                sr_analysis: { signal: srAnalysis.srSignal, detail: srAnalysis.detail, support: srAnalysis.supportLevel, resistance: srAnalysis.resistanceLevel },
                model_votes: modelVotes, vote_summary: tally,
                forecast: choppyForecast, forecast_unavailable: choppyForecast ? undefined : choppyUnavailable,
                backtest, backtest_unavailable: backtest ? undefined : backtestUnavailable,
                expert: expertSummary ? { ...expertSummary, engines_agree: enginesAgreeWith('HOLD') } : null,
                data_flags: [...dataFlags, ...backtestWarningsFor('HOLD')],
                core_confidence_calibrated: coreConfidenceCalibrated,
                models: null, patterns: [], candlestick_patterns: [], indicators: {}, visual_patterns: []
            };
        }

        // Pro trader rule: ONLY trade when confluence supports the direction
        if (totalDirection > dirThreshold && finalConfidence > confThreshold) {
            const srSupportsLong = srAnalysis.srSignal === 'BOUNCE' || srAnalysis.srSignal === 'NEAR_SUPPORT' || features.sr_distance_ratio < 0.6;
            const volSupportsLong = volumeAnalysis.signal === 'VOLUME_SPIKE_SUPPORT' || volumeAnalysis.signal === 'OBV_BULL_DIVERGENCE' || volumeAnalysis.direction > 0;
            const sentimentOk = sentimentResult.score >= -0.2; // not strongly bearish
            if ((srSupportsLong && sentimentOk) || confluenceLevel === 'OCTET' || confluenceLevel === 'SEXTET' || confluenceLevel === 'QUINTUPLE' || confluenceLevel === 'TRIPLE') {
                signal = 'BUY';
            } else if (totalDirection > dirThreshold * 2 && volSupportsLong) {
                signal = 'BUY';
            }
        } else if (totalDirection < -dirThreshold && finalConfidence > confThreshold) {
            const srSupportsShort = srAnalysis.srSignal === 'BREAKDOWN' || srAnalysis.srSignal === 'NEAR_RESISTANCE' || features.sr_distance_ratio > 0.4;
            const volSupportsShort = volumeAnalysis.signal === 'OBV_BEAR_DIVERGENCE' || volumeAnalysis.direction < 0;
            const sentimentOk = sentimentResult.score <= 0.2; // not strongly bullish
            if ((srSupportsShort && sentimentOk) || confluenceLevel === 'OCTET' || confluenceLevel === 'SEXTET' || confluenceLevel === 'QUINTUPLE' || confluenceLevel === 'TRIPLE') {
                signal = 'SELL';
            } else if (totalDirection < -dirThreshold * 2 && volSupportsShort) {
                signal = 'SELL';
            }
        }

        // Pro trader rule: Don't trade against MTF daily bias with low confidence
        if (mtfStatus === 'CONFLICTING' && finalConfidence < 65) signal = 'HOLD';

        // Weak volume = don't trade (no market conviction)
        if (volumeAnalysis.signal === 'WEAK_VOLUME' && confluenceLevel !== 'OCTET' && confluenceLevel !== 'SEXTET') signal = 'HOLD';

        // A directional call needs more models leaning with it than against it.
        let downgradeReason: string | null = null;
        if (signal !== 'HOLD' && tally.agree <= tally.oppose) {
            downgradeReason = `Held back from ${signal}: ${tally.summary}.`;
            console.log(`[PredictV3] ${downgradeReason}`);
            signal = 'HOLD';
        }

        // --- 9. PRICE TARGET & RISK MANAGEMENT ---
        const latestVol = volatility.length > 0 ? volatility[volatility.length - 1] : 2;
        const latestATR = latestATRVal;

        const predictedChange = totalDirection * (finalConfidence / 100) * (latestVol / 50);
        const predictedPrice = currentPrice * (1 + predictedChange);

        const rr = calculateRiskReward(currentPrice, signal, features, latestATR);

        // DayTrader gate (day-trader-skill, MIT; adapted in lib/ml/daytraderChecks):
        // stop required, R:R >= 1.5 with NO confluence bypass (trader-risk), stop
        // outside the noise band (trader-exit), no chasing extended moves
        // (trader-entry/scanner), risk re-measured at a fresh price, IST entry
        // window (no fresh intraday entries while the opening range forms or in
        // the last 30 minutes). A block holds the signal back to HOLD.
        const volSlice = volume.slice(-20);
        const avgVolume20 = volSlice.length ? volSlice.reduce((a, b) => a + b, 0) / volSlice.length : null;
        const daytrader = evaluateDaytraderChecks({
            side: signal === 'BUY' ? 'BUY' : signal === 'SELL' ? 'SELL' : 'HOLD',
            entryPrice: currentPrice, stopLoss: rr.stopLoss, takeProfit: rr.takeProfit,
            atr: latestATR, assetType, timeframe,
            vwap: features.vwap ?? null,
            lastVolume: volume.length ? volume[volume.length - 1] : null,
            avgVolume20,
            freshPrice: providedPrice && providedPrice > 0 ? providedPrice : null,
            now: new Date(), lastBarClosed: true,
        });
        if (signal !== 'HOLD' && daytrader.verdict === 'blocked') {
            downgradeReason = downgradeReason ?? `DayTrader gate held back ${signal}: ${daytrader.blockReasons.join(' ')}`;
            console.log(`[PredictV3] DAYTRADER GATE: ${daytrader.blockReasons.join(' | ')}`);
            signal = 'HOLD';
        }

        // Collect all identified patterns
        const allPatterns = [
            ...structuralPatterns.patterns,
            ...(cnnResult && cnnResult.pattern !== 'ERROR' ? [cnnResult.pattern] : []),
            ...(pythonAI?.patterns || []),
            ...features.candlestick_patterns.filter(p => p.position >= close.length - 5).map(p => p.name)
        ];

        const now = new Date();
        const horizonMsMap: Record<string, number> = {
            '5m': 5 * 60_000,
            '15m': 15 * 60_000,
            '30m': 30 * 60_000,
            '1h': 60 * 60_000,
            '4h': 4 * 60 * 60_000,
            '1d': 24 * 60 * 60_000,
            '1w': 7 * 24 * 60 * 60_000,
        };
        const validTill = new Date(now.getTime() + (horizonMsMap[timeframe] ?? 4 * 60 * 60_000));

        console.log(`[PredictV3] FINAL: ${signal} | Conf: ${finalConfidence.toFixed(1)}% | Confluence: ${confluenceLevel} | Sentiment: ${sentimentResult.label} | Volume: ${volumeAnalysis.signal} | MTF: ${mtfStatus} | Regime: ${regime} | R:R: ${rr.riskRewardRatio.toFixed(2)}`);

        // Candle-by-candle forecast path at finer granularity than the horizon
        // (4h horizon → sixteen 15m candles), anchored on the model target.
        const { forecast, unavailable: forecastUnavailable } = buildForecastFromStep(timeframe, await forecastStepPromise, predictedPrice, finalConfidence);

        return {
            success: true,
            asset,
            type: assetType,
            timeframe,
            current_price: currentPrice,
            predicted_price: predictedPrice,
            prediction_change_percent: ((predictedPrice - currentPrice) / currentPrice) * 100,
            signal,
            confidence: finalConfidence,
            stop_loss: rr.stopLoss,
            take_profit: rr.takeProfit,
            risk_reward_ratio: rr.riskRewardRatio,
            market_regime: regime,
            prediction_time: now.toISOString(),
            predicted_time: validTill.toISOString(),
            confluence: confluenceLevel,
            mtf_status: mtfStatus,
            model_votes: modelVotes,
            vote_summary: tally,
            downgrade_reason: downgradeReason,
            daytrader,
            forecast,
            forecast_unavailable: forecast ? undefined : forecastUnavailable,
            backtest,
            backtest_unavailable: backtest ? undefined : backtestUnavailable,
            expert: expertSummary ? { ...expertSummary, engines_agree: enginesAgreeWith(signal) } : null,
            data_flags: [...dataFlags, ...backtestWarningsFor(signal)],
            core_confidence_calibrated: coreConfidenceCalibrated,
            // Detailed model outputs
            models: {
                technical_ensemble: { signal: ensembleResult.signal, confidence: ensembleResult.confidence, direction: ensembleResult.direction },
                random_forest: { prediction: rfPrediction.prediction, confidence: rfPrediction.confidence, oob_accuracy: rfModel.oobAccuracy },
                lstm: { trend: lstmResult.trend, prediction: lstmResult.prediction, confidence: lstmResult.confidence, engine: 'heuristic-fallback' },
                support_resistance: { signal: srAnalysis.srSignal, direction: srAnalysis.direction, confidence: srAnalysis.confidence, detail: srAnalysis.detail, support: srAnalysis.supportLevel, resistance: srAnalysis.resistanceLevel },
                volume_profile: { signal: volumeAnalysis.signal, direction: volumeAnalysis.direction, confidence: volumeAnalysis.confidence, detail: volumeAnalysis.detail, obv_trend: volumeAnalysis.obvTrend },
                sentiment: { label: sentimentResult.label, score: sentimentResult.score, confidence: sentimentResult.confidence, source: sentimentResult.source, articles: sentimentResult.articleCount },
                cnn_pattern: cnnResult ? { pattern: cnnResult.pattern, confidence: cnnResult.confidence, bullish_signal: cnnResult.bullishSignal } : null,
                python_visual: pythonAI ? { direction: pythonAI.direction, confidence: pythonAI.confidence } : null
            },
            win_rate: { rate: winRateResult.winRate, samples: winRateResult.sampleSize, correction_applied: winRateResult.correctionFactor },
            sr_analysis: { signal: srAnalysis.srSignal, detail: srAnalysis.detail, support: srAnalysis.supportLevel, resistance: srAnalysis.resistanceLevel },
            patterns: allPatterns,
            candlestick_patterns: features.candlestick_patterns.filter(p => p.position >= close.length - 10).map(p => ({ name: p.name, type: p.type, strength: p.strength })),
            indicators: {
                rsi14: features.rsi14,
                macd_histogram: features.macd_histogram,
                bb_position: features.bb_position,
                adx: features.adx,
                ichimoku_signal: features.ichimoku_signal,
                supertrend_direction: features.supertrend_direction,
                vwap_deviation: features.vwap_deviation,
                volume_ratio: features.volume_ratio,
                support: srAnalysis.supportLevel || features.nearest_support,
                resistance: srAnalysis.resistanceLevel || features.nearest_resistance,
                sr_signal: srAnalysis.srSignal,
                sr_position: features.sr_distance_ratio,
                obv_trend: volumeAnalysis.obvTrend,
                regime
            },
            visual_patterns: pythonAI?.patterns || []
        };
    } catch (e: any) {
        console.error('[PredictV2] Error:', e);
        return { success: false, error: e.message };
    }
}

// ============================================
// POST HANDLER
// ============================================

export async function POST(req: Request) {
    try {
        const cookieStore = await cookies();
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        // Signed-in users get their signal saved; guests (or a missing Supabase config)
        // still get the full analysis, it just is not persisted.
        let user: { id: string } | null = null;
        let supabase: ReturnType<typeof createServerClient> | null = null;
        if (supabaseUrl && supabaseKey) {
            supabase = createServerClient(supabaseUrl, supabaseKey, {
                cookies: {
                    get(name: string) { return cookieStore.get(name)?.value; },
                    set(name: string, value: string, options: CookieOptions) { try { cookieStore.set({ name, value, ...options }); } catch { /* read-only in some contexts */ } },
                    remove(name: string, options: CookieOptions) { try { cookieStore.set({ name, value: '', ...options }); } catch { /* read-only */ } },
                },
            });
            try {
                const { data } = await supabase.auth.getUser();
                user = data.user ?? null;
            } catch {
                user = null;
            }
        }

        const limit = checkRateLimit(`predict:${user?.id ?? clientKey(req)}`, user ? 30 : 10, 60_000);
        if (!limit.allowed) {
            return NextResponse.json({ success: false, error: 'Too many analysis runs. Wait a minute and try again.' }, { status: 429 });
        }

        const { coinId, coinName, timeframe, type, currentPrice, symbol: providedSymbol } = await req.json();
        const isCrypto = type === 'crypto' || ["btc", "eth", "sol", "doge", "xrp", "ada", "dot"].includes(providedSymbol?.toLowerCase() || coinId?.toLowerCase());
        const assetType = isCrypto ? 'crypto' : 'stock';
        const assetName = String(isCrypto ? (providedSymbol || coinId) : (providedSymbol || coinName || coinId) || '').trim();
        if (!assetName) return NextResponse.json({ success: false, error: 'symbol is required' }, { status: 400 });

        const result = await generatePrediction(assetName, assetType, timeframe || '4h', currentPrice);
        if (!result.success) return NextResponse.json({ success: false, error: result.error }, { status: 502 });

        if (!user || !supabase || !supabaseUrl) {
            return NextResponse.json({ success: true, saved: false, prediction: result });
        }

        // --- PERSIST PREDICTION TO DATABASE ---
        try {
            const predictionsTable = assetType === 'crypto' ? 'crypto_predictions' : 'stock_predictions';
            
            // Use service role if available to bypass RLS edge cases, otherwise authenticated client
            let dbClient = supabase;
            if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
                const { createClient } = await import('@supabase/supabase-js');
                dbClient = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY);
            }

            const nowIso = new Date().toISOString();
            const predictionData: any = {
                user_id: user.id,
                timeframe: result.timeframe || '4h',
                current_price: result.current_price,
                predicted_price: result.predicted_price,
                prediction_change_percent: result.prediction_change_percent,
                created_at: nowIso
            };

            if (assetType === 'stock') {
                predictionData.stock_name = assetName.toUpperCase();
                predictionData.signal = result.signal;
                predictionData.trend = result.signal;
                predictionData.confidence = Math.round(result.confidence);
                predictionData.accuracy_percent = Math.round(result.confidence);
                predictionData.stop_loss_price = result.stop_loss;
                predictionData.prediction_time_ist = result.prediction_time || nowIso;
                predictionData.model = 'v4-elite-ensemble-lstm';
                predictionData.status = 'completed';
            } else {
                predictionData.coin = assetName.toUpperCase();
                predictionData.coin_id = assetName.toLowerCase();
                predictionData.trend = result.signal;
                predictionData.confidence = Math.round(result.confidence);
                predictionData.stop_loss = result.stop_loss;
                predictionData.predicted_time_ist = result.predicted_time || result.prediction_time || nowIso;
                predictionData.model_used = 'pro-engine-v3.0';
                predictionData.status = 'completed';
            }

            const { data: insertedRow, error: insErr } = await dbClient
                .from(predictionsTable)
                .insert(predictionData)
                .select('id')
                .single();

            if (insErr) {
                console.error(`[API] Storage failed for ${assetName} (${predictionsTable}):`, insErr.message || insErr);
            } else if (insertedRow?.id) {
                (result as any).id = insertedRow.id;
                console.log(`[API] Persisted prediction ${insertedRow.id} for ${assetName} to ${predictionsTable}.`);
            }
        } catch (storageErr: any) {
            console.error('[API] Storage exception:', storageErr.message || storageErr);
        }

        return NextResponse.json({ success: true, saved: Boolean((result as any).id), prediction: result });
    } catch (e: any) {
        console.error('[API] POST Error:', e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
