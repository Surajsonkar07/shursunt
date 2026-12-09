/**
 * Support/resistance line analyzer — shared by /api/predict (live signal) and
 * src/lib/ml/backtest.ts (walk-forward evaluation), so both use identical logic.
 * Detects dynamic support levels from price history and determines:
 * - Is price bouncing off support? (BUY signal)
 * - Is price breaking down through support? (SELL signal)
 * - How close is the price to a key level?
 * Returns a direction (-1 to +1) and confidence.
 */
export function analyzeSupportLines(
    close: number[],
    high: number[],
    low: number[],
    atr: number
): { direction: number; confidence: number; srSignal: string; detail: string; supportLevel: number; resistanceLevel: number } {
    if (close.length < 30) return { direction: 0, confidence: 0, srSignal: 'NEUTRAL', detail: 'Not enough data', supportLevel: 0, resistanceLevel: 0 };

    const current = close[close.length - 1];
    const lookback = Math.min(close.length, 100);
    const recentClose = close.slice(-lookback);
    const recentHigh = high.slice(-lookback);
    const recentLow = low.slice(-lookback);

    // --- 1. Find key support levels (local minima clusters) ---
    const swingLows: number[] = [];
    for (let i = 2; i < recentLow.length - 2; i++) {
        if (
            recentLow[i] < recentLow[i - 1] &&
            recentLow[i] < recentLow[i - 2] &&
            recentLow[i] < recentLow[i + 1] &&
            recentLow[i] < recentLow[i + 2]
        ) {
            swingLows.push(recentLow[i]);
        }
    }

    // --- 2. Find key resistance levels (local maxima clusters) ---
    const swingHighs: number[] = [];
    for (let i = 2; i < recentHigh.length - 2; i++) {
        if (
            recentHigh[i] > recentHigh[i - 1] &&
            recentHigh[i] > recentHigh[i - 2] &&
            recentHigh[i] > recentHigh[i + 1] &&
            recentHigh[i] > recentHigh[i + 2]
        ) {
            swingHighs.push(recentHigh[i]);
        }
    }

    // --- 3. Cluster levels within 1 ATR ---
    const cluster = (levels: number[], tolerance: number): number[] => {
        if (levels.length === 0) return [];
        const sorted = [...levels].sort((a, b) => a - b);
        const clusters: number[] = [];
        let group = [sorted[0]];
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] - sorted[i - 1] < tolerance) {
                group.push(sorted[i]);
            } else {
                clusters.push(group.reduce((a, b) => a + b) / group.length);
                group = [sorted[i]];
            }
        }
        clusters.push(group.reduce((a, b) => a + b) / group.length);
        return clusters;
    };

    const tolerance = atr * 1.0;
    const supportLevels = cluster(swingLows, tolerance).filter(l => l < current);
    const resistanceLevels = cluster(swingHighs, tolerance).filter(l => l > current);

    // Nearest support and resistance
    const nearestSupport = supportLevels.length > 0 ? Math.max(...supportLevels) : current * 0.97;
    const nearestResistance = resistanceLevels.length > 0 ? Math.min(...resistanceLevels) : current * 1.03;

    const distToSupport = current - nearestSupport;
    const distToResistance = nearestResistance - current;
    const totalRange = distToSupport + distToResistance;
    const srPosition = totalRange > 0 ? distToSupport / totalRange : 0.5; // 0 = at support, 1 = at resistance

    // --- 4. Detect bounce (last 3 candles low tested support and reversed up) ---
    const last3Lows = low.slice(-3);
    const bounceThreshold = atr * 0.5;
    const isBouncing = last3Lows.some(l => Math.abs(l - nearestSupport) < bounceThreshold) && close[close.length - 1] > close[close.length - 2];

    // --- 5. Detect breakdown (price closed below support) ---
    const prevClose = close[close.length - 2] || current;
    const isBreaking = prevClose > nearestSupport && current < nearestSupport;

    // --- 6. Compute direction and confidence ---
    let direction = 0;
    let confidence = 50;
    let srSignal = 'NEUTRAL';
    let detail = '';

    if (isBreaking) {
        direction = -1;
        confidence = 80;
        srSignal = 'BREAKDOWN';
        detail = `Broke below support ₹${nearestSupport.toFixed(2)}`;
    } else if (isBouncing && distToSupport < atr * 1.5) {
        direction = 1;
        confidence = 78;
        srSignal = 'BOUNCE';
        detail = `Bouncing off support ₹${nearestSupport.toFixed(2)}`;
    } else if (srPosition < 0.25) {
        // Near support — bullish bias
        direction = 0.6;
        confidence = 62;
        srSignal = 'NEAR_SUPPORT';
        detail = `Near support ₹${nearestSupport.toFixed(2)} (${((distToSupport / current) * 100).toFixed(1)}% away)`;
    } else if (srPosition > 0.75) {
        // Near resistance — bearish bias
        direction = -0.5;
        confidence = 58;
        srSignal = 'NEAR_RESISTANCE';
        detail = `Near resistance ₹${nearestResistance.toFixed(2)} (${((distToResistance / current) * 100).toFixed(1)}% away)`;
    } else {
        // Mid-range — neutral
        direction = 0;
        confidence = 45;
        srSignal = 'MID_RANGE';
        detail = `Between S:₹${nearestSupport.toFixed(2)} R:₹${nearestResistance.toFixed(2)}`;
    }

    return { direction, confidence, srSignal, detail, supportLevel: nearestSupport, resistanceLevel: nearestResistance };
}
