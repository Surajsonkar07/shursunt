/**
 * Technical-analysis primitives. Pure functions over number arrays; every output array is
 * aligned with its input (same length) and holds NaN until the indicator has warmed up.
 */

export const isNum = (v: number | undefined | null): v is number => typeof v === "number" && Number.isFinite(v);

export function sma(values: number[], period: number): number[] {
    const out = new Array<number>(values.length).fill(NaN);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
        sum += values[i];
        if (i >= period) sum -= values[i - period];
        if (i >= period - 1) out[i] = sum / period;
    }
    return out;
}

/** Exponential moving average, seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): number[] {
    const out = new Array<number>(values.length).fill(NaN);
    if (values.length < period) return out;
    const k = 2 / (period + 1);
    let prev = 0;
    for (let i = 0; i < period; i++) prev += values[i];
    prev /= period;
    out[period - 1] = prev;
    for (let i = period; i < values.length; i++) {
        prev = values[i] * k + prev * (1 - k);
        out[i] = prev;
    }
    return out;
}

/** Wilder's smoothing (RMA) — used by RSI, ATR and ADX. */
function rma(values: number[], period: number, start = 0): number[] {
    const out = new Array<number>(values.length).fill(NaN);
    if (values.length < start + period) return out;
    let prev = 0;
    for (let i = start; i < start + period; i++) prev += values[i];
    prev /= period;
    out[start + period - 1] = prev;
    for (let i = start + period; i < values.length; i++) {
        prev = (prev * (period - 1) + values[i]) / period;
        out[i] = prev;
    }
    return out;
}

export function rsi(close: number[], period = 14): number[] {
    const gains = new Array<number>(close.length).fill(0);
    const losses = new Array<number>(close.length).fill(0);
    for (let i = 1; i < close.length; i++) {
        const d = close[i] - close[i - 1];
        gains[i] = d > 0 ? d : 0;
        losses[i] = d < 0 ? -d : 0;
    }
    const ag = rma(gains, period, 1);
    const al = rma(losses, period, 1);
    return close.map((_, i) => {
        if (!isNum(ag[i]) || !isNum(al[i])) return NaN;
        if (al[i] === 0) return ag[i] === 0 ? 50 : 100;
        return 100 - 100 / (1 + ag[i] / al[i]);
    });
}

export function macd(close: number[], fast = 12, slow = 26, signalPeriod = 9) {
    const ef = ema(close, fast);
    const es = ema(close, slow);
    const line = close.map((_, i) => (isNum(ef[i]) && isNum(es[i]) ? ef[i] - es[i] : NaN));
    const firstValid = line.findIndex(isNum);
    const signal = new Array<number>(close.length).fill(NaN);
    if (firstValid >= 0) {
        const sig = ema(line.slice(firstValid), signalPeriod);
        for (let i = 0; i < sig.length; i++) signal[firstValid + i] = sig[i];
    }
    const hist = line.map((v, i) => (isNum(v) && isNum(signal[i]) ? v - signal[i] : NaN));
    return { line, signal, hist };
}

export function stochRsi(close: number[], rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
    const r = rsi(close, rsiPeriod);
    const raw = r.map((v, i) => {
        if (i < stochPeriod - 1 || !isNum(v)) return NaN;
        let lo = Infinity;
        let hi = -Infinity;
        for (let j = i - stochPeriod + 1; j <= i; j++) {
            if (!isNum(r[j])) return NaN;
            lo = Math.min(lo, r[j]);
            hi = Math.max(hi, r[j]);
        }
        return hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100;
    });
    const smooth = (arr: number[], p: number) => {
        const first = arr.findIndex(isNum);
        const out = new Array<number>(arr.length).fill(NaN);
        if (first < 0) return out;
        const s = sma(arr.slice(first), p);
        for (let i = 0; i < s.length; i++) out[first + i] = s[i];
        return out;
    };
    const k = smooth(raw, kSmooth);
    const d = smooth(k, dSmooth);
    return { k, d };
}

export function bollinger(close: number[], period = 20, mult = 2) {
    const mid = sma(close, period);
    const upper = new Array<number>(close.length).fill(NaN);
    const lower = new Array<number>(close.length).fill(NaN);
    const pctB = new Array<number>(close.length).fill(NaN);
    const width = new Array<number>(close.length).fill(NaN);
    for (let i = period - 1; i < close.length; i++) {
        let v = 0;
        for (let j = i - period + 1; j <= i; j++) v += (close[j] - mid[i]) ** 2;
        const sd = Math.sqrt(v / period);
        upper[i] = mid[i] + mult * sd;
        lower[i] = mid[i] - mult * sd;
        pctB[i] = upper[i] === lower[i] ? 0.5 : (close[i] - lower[i]) / (upper[i] - lower[i]);
        width[i] = mid[i] ? (upper[i] - lower[i]) / mid[i] : NaN;
    }
    return { mid, upper, lower, pctB, width };
}

export function trueRange(high: number[], low: number[], close: number[]): number[] {
    return high.map((h, i) => (i === 0 ? h - low[i] : Math.max(h - low[i], Math.abs(h - close[i - 1]), Math.abs(low[i] - close[i - 1]))));
}

export function atr(high: number[], low: number[], close: number[], period = 14): number[] {
    return rma(trueRange(high, low, close), period, 0);
}

export function adx(high: number[], low: number[], close: number[], period = 14) {
    const n = close.length;
    const plusDM = new Array<number>(n).fill(0);
    const minusDM = new Array<number>(n).fill(0);
    for (let i = 1; i < n; i++) {
        const up = high[i] - high[i - 1];
        const down = low[i - 1] - low[i];
        plusDM[i] = up > down && up > 0 ? up : 0;
        minusDM[i] = down > up && down > 0 ? down : 0;
    }
    const tr = rma(trueRange(high, low, close), period, 1);
    const p = rma(plusDM, period, 1);
    const m = rma(minusDM, period, 1);
    const plusDI = close.map((_, i) => (isNum(tr[i]) && tr[i] > 0 ? (100 * p[i]) / tr[i] : NaN));
    const minusDI = close.map((_, i) => (isNum(tr[i]) && tr[i] > 0 ? (100 * m[i]) / tr[i] : NaN));
    const dx = close.map((_, i) => {
        const a = plusDI[i];
        const b = minusDI[i];
        if (!isNum(a) || !isNum(b) || a + b === 0) return NaN;
        return (100 * Math.abs(a - b)) / (a + b);
    });
    const first = dx.findIndex(isNum);
    const out = new Array<number>(n).fill(NaN);
    if (first >= 0) {
        const s = rma(dx.slice(first), period, 0);
        for (let i = 0; i < s.length; i++) out[first + i] = s[i];
    }
    return { adx: out, plusDI, minusDI };
}

export function obv(close: number[], volume: number[]): number[] {
    const out = new Array<number>(close.length).fill(0);
    for (let i = 1; i < close.length; i++) {
        out[i] = out[i - 1] + (close[i] > close[i - 1] ? volume[i] : close[i] < close[i - 1] ? -volume[i] : 0);
    }
    return out;
}

/** Rolling volume-weighted average price over `period` bars (typical price × volume). */
export function rollingVwap(high: number[], low: number[], close: number[], volume: number[], period = 20): number[] {
    const out = new Array<number>(close.length).fill(NaN);
    let pv = 0;
    let vv = 0;
    for (let i = 0; i < close.length; i++) {
        const tp = (high[i] + low[i] + close[i]) / 3;
        pv += tp * volume[i];
        vv += volume[i];
        if (i >= period) {
            const tpo = (high[i - period] + low[i - period] + close[i - period]) / 3;
            pv -= tpo * volume[i - period];
            vv -= volume[i - period];
        }
        if (i >= period - 1) out[i] = vv > 0 ? pv / vv : close[i];
    }
    return out;
}

/** Supertrend. dir = +1 while price is above the trailing line (uptrend), -1 below. */
export function supertrend(high: number[], low: number[], close: number[], period = 10, mult = 3) {
    const a = atr(high, low, close, period);
    const n = close.length;
    const line = new Array<number>(n).fill(NaN);
    const dir = new Array<number>(n).fill(0);
    let upper = NaN;
    let lower = NaN;
    for (let i = 0; i < n; i++) {
        if (!isNum(a[i])) continue;
        const mid = (high[i] + low[i]) / 2;
        const bu = mid + mult * a[i];
        const bl = mid - mult * a[i];
        if (!isNum(upper)) {
            upper = bu;
            lower = bl;
            dir[i] = close[i] >= mid ? 1 : -1;
        } else {
            upper = bu < upper || close[i - 1] > upper ? bu : upper;
            lower = bl > lower || close[i - 1] < lower ? bl : lower;
            const prev = dir[i - 1] || 1;
            dir[i] = prev === 1 ? (close[i] < lower ? -1 : 1) : close[i] > upper ? 1 : -1;
        }
        line[i] = dir[i] === 1 ? lower : upper;
    }
    return { line, dir };
}

export function ichimoku(high: number[], low: number[], close: number[]) {
    const mid = (period: number) =>
        close.map((_, i) => {
            if (i < period - 1) return NaN;
            let hi = -Infinity;
            let lo = Infinity;
            for (let j = i - period + 1; j <= i; j++) {
                hi = Math.max(hi, high[j]);
                lo = Math.min(lo, low[j]);
            }
            return (hi + lo) / 2;
        });
    const tenkan = mid(9);
    const kijun = mid(26);
    const spanBraw = mid(52);
    // Cloud that applies to bar i was projected 26 bars earlier.
    const spanA = close.map((_, i) => (i >= 26 && isNum(tenkan[i - 26]) && isNum(kijun[i - 26]) ? (tenkan[i - 26] + kijun[i - 26]) / 2 : NaN));
    const spanB = close.map((_, i) => (i >= 26 ? spanBraw[i - 26] : NaN));
    return { tenkan, kijun, spanA, spanB };
}

export interface Pivot {
    index: number;
    price: number;
    kind: "high" | "low";
}

/** Swing highs/lows: a bar whose high (low) is the extreme of `left` bars before and `right` after. */
export function pivots(high: number[], low: number[], left = 3, right = 3): Pivot[] {
    const out: Pivot[] = [];
    for (let i = left; i < high.length - right; i++) {
        let isHigh = true;
        let isLow = true;
        for (let j = i - left; j <= i + right; j++) {
            if (j === i) continue;
            if (high[j] >= high[i]) isHigh = false;
            if (low[j] <= low[i]) isLow = false;
            if (!isHigh && !isLow) break;
        }
        if (isHigh) out.push({ index: i, price: high[i], kind: "high" });
        if (isLow) out.push({ index: i, price: low[i], kind: "low" });
    }
    return out;
}

/** Pearson correlation of two equal-length series. */
export function correlation(a: number[], b: number[]): number | null {
    const n = Math.min(a.length, b.length);
    if (n < 20) return null;
    let sa = 0;
    let sb = 0;
    for (let i = 0; i < n; i++) {
        sa += a[i];
        sb += b[i];
    }
    const ma = sa / n;
    const mb = sb / n;
    let cov = 0;
    let va = 0;
    let vb = 0;
    for (let i = 0; i < n; i++) {
        cov += (a[i] - ma) * (b[i] - mb);
        va += (a[i] - ma) ** 2;
        vb += (b[i] - mb) ** 2;
    }
    if (va === 0 || vb === 0) return null;
    return cov / Math.sqrt(va * vb);
}

/** Beta of `asset` returns against `market` returns (how far the asset moves per 1% market move). */
export function beta(asset: number[], market: number[]): number | null {
    const n = Math.min(asset.length, market.length);
    if (n < 20) return null;
    const ma = asset.slice(0, n).reduce((s, v) => s + v, 0) / n;
    const mm = market.slice(0, n).reduce((s, v) => s + v, 0) / n;
    let cov = 0;
    let vm = 0;
    for (let i = 0; i < n; i++) {
        cov += (asset[i] - ma) * (market[i] - mm);
        vm += (market[i] - mm) ** 2;
    }
    return vm === 0 ? null : cov / vm;
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Linear-regression slope of the last `n` values, as a fraction of their mean per bar. */
export function slopePct(values: number[], end: number, n: number): number {
    const start = end - n + 1;
    if (start < 0) return 0;
    let sx = 0;
    let sy = 0;
    let sxy = 0;
    let sxx = 0;
    let count = 0;
    for (let i = start; i <= end; i++) {
        const y = values[i];
        if (!isNum(y)) return 0;
        const x = i - start;
        sx += x;
        sy += y;
        sxy += x * y;
        sxx += x * x;
        count++;
    }
    const denom = count * sxx - sx * sx;
    if (denom === 0 || sy === 0) return 0;
    const slope = (count * sxy - sx * sy) / denom;
    return slope / (sy / count);
}
