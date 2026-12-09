/**
 * Outcome Tracker
 * Fetches historical win rates from Supabase prediction tables.
 * Used to apply a per-asset, per-signal confidence correction factor.
 *
 * SQL required (run in Supabase):
 *   ALTER TABLE crypto_predictions ADD COLUMN IF NOT EXISTS outcome TEXT;      -- 'WIN' | 'LOSS' | 'PENDING'
 *   ALTER TABLE crypto_predictions ADD COLUMN IF NOT EXISTS was_correct BOOLEAN;
 *   ALTER TABLE stock_predictions  ADD COLUMN IF NOT EXISTS outcome TEXT;
 *   ALTER TABLE stock_predictions  ADD COLUMN IF NOT EXISTS was_correct BOOLEAN;
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getCandles } from '@/lib/market/candles';

// Lazily built; a missing config must degrade to "no history" (neutral factor), not crash import.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase: SupabaseClient | null = supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
    : null;

export interface WinRateResult {
    winRate: number;          // 0-1
    sampleSize: number;
    correctionFactor: number; // +/- adjustment to confidence (max ±15)
}

const winRateCache = new Map<string, { result: WinRateResult; timestamp: number }>();
const CACHE_MS = 30 * 60 * 1000; // 30 minutes

export async function fetchWinRate(asset: string, assetType: 'stock' | 'crypto'): Promise<WinRateResult> {
    const cacheKey = `${assetType}_${asset}`;
    const cached = winRateCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_MS) return cached.result;

    const table = assetType === 'crypto' ? 'crypto_predictions' : 'stock_predictions';
    const assetCol = assetType === 'crypto' ? 'coin' : 'stock_name';

    if (!supabase) return { winRate: 0.5, sampleSize: 0, correctionFactor: 0 };
    try {
        const { data, error } = await supabase
            .from(table)
            .select('was_correct')
            .eq(assetCol, asset.toUpperCase())
            .not('was_correct', 'is', null)
            .or('outcome.is.null,outcome.neq.NO_TRADE')
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data || data.length < 5) {
            // Not enough data → neutral factor
            return { winRate: 0.5, sampleSize: 0, correctionFactor: 0 };
        }

        const wins = data.filter(r => r.was_correct === true).length;
        const winRate = wins / data.length;

        // Scale correction: 50% win = 0, 80%+ win = +15, 20%- win = -15
        const deviation = winRate - 0.5;
        const correctionFactor = Math.round(deviation * 30); // max ±15

        const result: WinRateResult = { winRate, sampleSize: data.length, correctionFactor };
        winRateCache.set(cacheKey, { result, timestamp: Date.now() });
        return result;
    } catch {
        return { winRate: 0.5, sampleSize: 0, correctionFactor: 0 };
    }
}

/**
 * Grade expired predictions against the actual price at/after their expiry bar.
 * Returns the number resolved. HOLD rows become NO_TRADE (excluded from win rate so
 * they are never reprocessed); directional rows become WIN/LOSS with was_correct set.
 * The previous version only wrote PENDING forever, so the win-rate correction above
 * always saw zero graded samples and never influenced any prediction.
 */
export async function resolveExpiredPredictions(assetType: 'stock' | 'crypto'): Promise<number> {
    if (!supabase) return 0;
    const table = assetType === 'crypto' ? 'crypto_predictions' : 'stock_predictions';
    const validTillCol = assetType === 'crypto' ? 'predicted_time_ist' : 'prediction_valid_till_ist';
    const symbolCol = assetType === 'crypto' ? 'coin' : 'stock_name';

    try {
        const cols = `id,current_price,predicted_price,trend,signal,${symbolCol},${validTillCol}`;
        let res = await supabase
            .from(table)
            .select(cols)
            .is('was_correct', null)
            .lt(validTillCol, new Date().toISOString())
            .or('outcome.is.null,outcome.eq.PENDING')
            .limit(20);
        if (res.error) {
            // Column drift between tables (e.g. no `signal` on crypto): fall back to all columns.
            res = await supabase
                .from(table)
                .select('*')
                .is('was_correct', null)
                .lt(validTillCol, new Date().toISOString())
                .or('outcome.is.null,outcome.eq.PENDING')
                .limit(20);
        }
        const rows = (res.data ?? []) as unknown as Record<string, unknown>[];
        if (res.error || rows.length === 0) return 0;

        let resolved = 0;
        const candleCache = new Map<string, { time: number; close: number }[]>();
        for (const row of rows) {
            const rowId = row.id as string;
            const entry = Number(row.current_price);
            const symbol = String(row[symbolCol] ?? '').toUpperCase().replace(/USDT$/, '');
            const validTill = row[validTillCol] ? new Date(String(row[validTillCol])).getTime() : NaN;
            if (!rowId || !(entry > 0) || !symbol || !Number.isFinite(validTill)) continue;

            const side = String(row.signal ?? row.trend ?? '').toUpperCase();
            if (side === 'HOLD' || side === '') {
                await supabase.from(table).update({ outcome: 'NO_TRADE', was_correct: false }).eq('id', rowId);
                resolved++;
                continue;
            }

            let bars = candleCache.get(symbol);
            if (!bars) {
                const set = await getCandles(symbol, assetType, '1h');
                bars = set.candles.map((c) => ({ time: c.time, close: c.close }));
                candleCache.set(symbol, bars);
            }
            const expirySec = Math.floor(validTill / 1000);
            const bar = bars.find((b) => b.time >= expirySec) ?? (bars.length && bars[bars.length - 1].time >= expirySec - 3 * 86400 ? bars[bars.length - 1] : undefined);
            if (!bar || !(bar.close > 0)) continue; // no price evidence yet — leave pending

            const correct = side === 'BUY' ? bar.close > entry : side === 'SELL' ? bar.close < entry : false;
            await supabase
                .from(table)
                .update({ outcome: correct ? 'WIN' : 'LOSS', was_correct: correct })
                .eq('id', rowId);
            resolved++;
        }
        return resolved;
    } catch (err) {
        console.warn('[OutcomeTracker] resolve failed:', (err as Error).message);
        return 0;
    }
}
