/**
 * DayTrader gate — accuracy rules adapted from the open-source day-trader-skill pack
 * (Jakeschincariol/day-trader-skill, MIT — trader-entry / trader-risk / trader-budget /
 * trader-exit / trader-scanner; copies in skills/day-trader-skill/).
 *
 * ShursunT is analysis-only (no broker, per its own disclaimer), so the upstream
 * order-placing flow is NOT ported. What is ported is the part that makes signals
 * more accurate:
 *  - trader-risk:  stop required, reward:risk must meet the floor (no confluence bypass),
 *                  risk re-measured from a fresh price, not the plan price.
 *  - trader-exit:  a stop too tight to survive normal wiggle is refused.
 *  - trader-entry: only CLOSED bars count; no fresh intraday entries while the
 *                  opening range is forming or in the last minutes of the session.
 *  - trader-scanner/budget: don't chase a move extended far from VWAP; size from
 *                  the stop distance (max-loss-per-trade), not from conviction.
 *
 * Pure functions, no I/O — unit-testable (scripts/test-daytrader-checks.ts).
 */

export type DaytraderSide = "BUY" | "SELL" | "HOLD";
export type DaytraderAssetType = "stock" | "crypto";

export interface DaytraderCheck {
    id: string;
    label: string;
    status: "pass" | "warn" | "block";
    detail: string;
}

export interface DaytraderSizing {
    /** Illustrative account the example is sized on (INR). Not user capital. */
    capital: number;
    riskPct: number;
    riskAmount: number;
    riskPerUnit: number;
    units: number;
    positionValue: number;
    maxLossAtStop: number;
    bindingLimit: string;
}

export interface DaytraderResult {
    verdict: "pass" | "blocked";
    checks: DaytraderCheck[];
    blockReasons: string[];
    entryWindow: string;
    sizing: DaytraderSizing | null;
    source: string;
}

export interface DaytraderInput {
    side: DaytraderSide;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    atr: number;
    assetType: DaytraderAssetType;
    timeframe: string;
    vwap?: number | null;
    lastVolume?: number | null;
    avgVolume20?: number | null;
    /** Live/fresh price if the caller has one (re-measure risk from it — trader-risk rule). */
    freshPrice?: number | null;
    /** Defaults to true: the predict route drops the still-forming candle upstream. */
    lastBarClosed?: boolean;
    now?: Date;
}

export const DAYTRADER_MIN_RR = 1.5;
export const DAYTRADER_MIN_STOP_ATR = 0.75;
const TIGHT_STOP_ATR = 0.5;
const EXTENDED_BLOCK_ATR = 2.5;
const EXTENDED_WARN_ATR = 1.8;
const VOLUME_WARN_X = 0.8;
const INTRADAY_TIMEFRAMES = ["5m", "15m", "30m", "1h"];
const SOURCE = "day-trader-skill (MIT) — trader-entry/risk/budget/exit/scanner, adapted for IST/NSE+crypto";

/** IST wall-clock parts for a Date, via Intl (no timezone math by hand). */
export function istParts(date: Date): { weekday: string; hour: number; minute: number } {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata", hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit",
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    let hour = Number(get("hour"));
    if (hour === 24) hour = 0; // en-GB can emit 24 at midnight
    return { weekday: get("weekday"), hour, minute: Number(get("minute")) };
}

export type EntryWindowStatus = "open" | "opening_range" | "late_window" | "pre_market" | "market_closed" | "daily_horizon" | "open_24x7";

/**
 * Entry window (trader-entry config no_entries_before/after, IST adaptation):
 * NSE session 09:15–15:30. Intraday stock signals only:
 *  - before 09:30: opening range still forming — no fresh entry (block)
 *  - 09:30–15:00: open
 *  - 15:00–15:30: last 30 minutes — no fresh entry (block)
 *  - weekends / outside session: market_closed (warn only — research on last close is still shown upstream)
 * Crypto trades 24x7; daily/weekly horizons are not day-trade entries.
 */
export function entryWindowStatus(assetType: DaytraderAssetType, timeframe: string, now: Date = new Date()): EntryWindowStatus {
    if (assetType === "crypto") return "open_24x7";
    if (!INTRADAY_TIMEFRAMES.includes(timeframe)) return "daily_horizon";
    const { weekday, hour, minute } = istParts(now);
    if (weekday === "Sat" || weekday === "Sun") return "market_closed";
    const mins = hour * 60 + minute;
    if (mins < 9 * 60 + 15) return "pre_market";
    if (mins < 9 * 60 + 30) return "opening_range";
    if (mins >= 15 * 60 && mins < 15 * 60 + 30) return "late_window";
    if (mins >= 15 * 60 + 30) return "market_closed";
    return "open";
}

export function riskRewardOf(side: DaytraderSide, entry: number, stop: number, target: number): number {
    const risk = side === "BUY" ? entry - stop : stop - entry;
    const reward = side === "BUY" ? target - entry : entry - target;
    return risk > 0 ? reward / risk : 0;
}

/** trader-budget sizing: units = min(max-loss limit, position cap). Example ₹1,00,000 account, 1% risk. */
export function sizePosition(entryPrice: number, riskPerUnit: number, capital = 100000, riskPct = 1): DaytraderSizing {
    const riskAmount = (capital * riskPct) / 100;
    const byRisk = riskPerUnit > 0 ? Math.floor(riskAmount / riskPerUnit) : 0;
    const byCap = entryPrice > 0 ? Math.floor((capital * 0.25) / entryPrice) : 0;
    const units = Math.max(0, Math.min(byRisk, byCap));
    const bindingLimit = units === 0
        ? "max loss: stop too far for ₹1,000 risk on this account size"
        : byRisk <= byCap ? "max loss per trade" : "position cap (25% of capital)";
    return {
        capital, riskPct, riskAmount, riskPerUnit: round2(riskPerUnit), units,
        positionValue: round2(units * entryPrice), maxLossAtStop: round2(units * riskPerUnit), bindingLimit,
    };
}

function round2(v: number): number { return Math.round(v * 100) / 100; }

export function evaluateDaytraderChecks(input: DaytraderInput): DaytraderResult {
    const { side, entryPrice: entry, stopLoss: stop, takeProfit: target, atr } = input;
    const checks: DaytraderCheck[] = [];
    const window = entryWindowStatus(input.assetType, input.timeframe, input.now ?? new Date());

    const windowCheck: DaytraderCheck = (() => {
        switch (window) {
            case "opening_range":
                return { id: "entry_window", label: "Entry window (IST)", status: side === "HOLD" ? "warn" : "block", detail: "Opening range (first 15 min) still forming — trader-entry waits for a close outside it. No fresh intraday entry before 09:30 IST." };
            case "late_window":
                return { id: "entry_window", label: "Entry window (IST)", status: side === "HOLD" ? "warn" : "block", detail: "Last 30 minutes of the NSE session — no fresh intraday entry (trader-entry no_entries_after adaptation)." };
            case "market_closed":
                return { id: "entry_window", label: "Entry window (IST)", status: "warn", detail: "NSE session closed (weekend/off-hours, holidays not checked) — signal is on last closed bars, research only." };
            case "pre_market":
                return { id: "entry_window", label: "Entry window (IST)", status: "warn", detail: "Before the 09:15 IST open — signal is on previous closed bars, research only." };
            case "open_24x7":
                return { id: "entry_window", label: "Entry window", status: "pass", detail: "Crypto trades 24x7 — no session window." };
            case "daily_horizon":
                return { id: "entry_window", label: "Entry window", status: "pass", detail: "Daily/weekly horizon is not a day-trade entry — session window does not apply." };
            default:
                return { id: "entry_window", label: "Entry window (IST)", status: "pass", detail: "Inside the intraday entry window (09:30–15:00 IST)." };
        }
    })();

    if (side === "HOLD") {
        checks.push(windowCheck);
        return { verdict: "pass", checks, blockReasons: [], entryWindow: window, sizing: null, source: SOURCE };
    }

    const riskPerUnit = side === "BUY" ? entry - stop : stop - entry;
    const rewardPerUnit = side === "BUY" ? target - entry : entry - target;
    const rr = riskPerUnit > 0 ? rewardPerUnit / riskPerUnit : 0;

    // trader-risk: a stop is required, on the correct side of the entry.
    checks.push(riskPerUnit > 0
        ? { id: "stop_required", label: "Stop / invalidation present", status: "pass", detail: `Invalidation ${stop} is ${riskPerUnit.toFixed(2)} away from entry ${entry}.` }
        : { id: "stop_required", label: "Stop / invalidation present", status: "block", detail: "No usable stop/invalidation on the correct side of the entry — trader-risk requires one." });

    // trader-exit: refuse a stop too tight to survive spread/normal wiggle.
    if (riskPerUnit > 0 && atr > 0) {
        const atrFrac = riskPerUnit / atr;
        const pctOfPrice = entry > 0 ? (riskPerUnit / entry) * 100 : 0;
        checks.push(atrFrac < TIGHT_STOP_ATR || pctOfPrice < 0.05
            ? { id: "stop_distance", label: "Stop distance survives noise", status: "block", detail: `Stop is only ${atrFrac.toFixed(2)}×ATR (${pctOfPrice.toFixed(3)}% of price) — inside normal wiggle/spread; trader-exit refuses this.` }
            : { id: "stop_distance", label: "Stop distance survives noise", status: "pass", detail: `Stop distance ${atrFrac.toFixed(2)}×ATR (${pctOfPrice.toFixed(2)}% of price) ≥ ${TIGHT_STOP_ATR}×ATR floor.` });
    } else if (atr > 0) {
        checks.push({ id: "stop_distance", label: "Stop distance survives noise", status: "warn", detail: "ATR unavailable — stop-distance check skipped." });
    }

    // trader-risk: reward:risk floor — NO confluence bypass (the upstream rule has none).
    checks.push(rr >= DAYTRADER_MIN_RR
        ? { id: "reward_risk_floor", label: `Reward:risk ≥ ${DAYTRADER_MIN_RR}`, status: "pass", detail: `R:R ${rr.toFixed(2)} meets the ${DAYTRADER_MIN_RR} floor.` }
        : { id: "reward_risk_floor", label: `Reward:risk ≥ ${DAYTRADER_MIN_RR}`, status: "block", detail: `R:R ${rr.toFixed(2)} is under the ${DAYTRADER_MIN_RR} floor — trader-risk blocks this regardless of model agreement.` });

    // trader-scanner/entry: do not chase a move extended far from VWAP.
    if (input.vwap != null && input.vwap > 0 && atr > 0) {
        const ext = side === "BUY" ? (entry - input.vwap) / atr : (input.vwap - entry) / atr;
        checks.push(ext > EXTENDED_BLOCK_ATR
            ? { id: "extended_from_vwap", label: "Not chasing an extended move", status: "block", detail: `Price is ${ext.toFixed(1)}×ATR from VWAP in the trade direction — extended; wait for a pullback instead of chasing (trader-entry/scanner).` }
            : ext > EXTENDED_WARN_ATR
                ? { id: "extended_from_vwap", label: "Not chasing an extended move", status: "warn", detail: `Price is ${ext.toFixed(1)}×ATR from VWAP — getting extended.` }
                : { id: "extended_from_vwap", label: "Not chasing an extended move", status: "pass", detail: `Price is ${ext.toFixed(1)}×ATR from VWAP — not extended.` });
    } else {
        checks.push({ id: "extended_from_vwap", label: "Not chasing an extended move", status: "warn", detail: "VWAP/ATR unavailable — extension check skipped." });
    }

    // trader-entry: volume confirmation on the trigger bar.
    if (input.lastVolume != null && input.avgVolume20 != null && input.avgVolume20 > 0) {
        const ratio = input.lastVolume / input.avgVolume20;
        checks.push(ratio < VOLUME_WARN_X
            ? { id: "volume_confirmation", label: "Volume confirmation", status: "warn", detail: `Last closed bar volume is ${ratio.toFixed(2)}× the 20-bar average (< ${VOLUME_WARN_X}×) — thin conviction.` }
            : { id: "volume_confirmation", label: "Volume confirmation", status: "pass", detail: `Last closed bar volume ${ratio.toFixed(2)}× the 20-bar average.` });
    } else {
        checks.push({ id: "volume_confirmation", label: "Volume confirmation", status: "warn", detail: "Volume data unavailable — confirmation check skipped." });
    }

    // trader-risk/budget: re-measure risk from a FRESH price, the higher side for a long
    // (lower for a short). A plan written minutes ago cannot understate today's risk.
    if (input.freshPrice != null && input.freshPrice > 0) {
        const fresh = input.freshPrice;
        const beyondStop = side === "BUY" ? fresh <= stop : fresh >= stop;
        if (beyondStop) {
            checks.push({ id: "fresh_price_recheck", label: "Fresh-price recheck", status: "block", detail: `Fresh price ${fresh} is already at/beyond the invalidation ${stop} — signal is stale.` });
        } else {
            const effEntry = side === "BUY" ? Math.max(entry, fresh) : Math.min(entry, fresh);
            const effRr = riskRewardOf(side, effEntry, stop, target);
            checks.push(effRr < DAYTRADER_MIN_RR
                ? { id: "fresh_price_recheck", label: "Fresh-price recheck", status: "block", detail: `At fresh price ${fresh}, R:R falls to ${effRr.toFixed(2)} (< ${DAYTRADER_MIN_RR}) — the move it was waiting for has mostly happened.` }
                : { id: "fresh_price_recheck", label: "Fresh-price recheck", status: "pass", detail: `R:R at fresh price ${fresh} is ${effRr.toFixed(2)} — still above the floor.` });
        }
    } else {
        checks.push({ id: "fresh_price_recheck", label: "Fresh-price recheck", status: "warn", detail: "No fresh price supplied — risk measured at the last closed bar only." });
    }

    // trader-entry: only CLOSED bars count (route drops the forming candle upstream).
    checks.push(input.lastBarClosed === false
        ? { id: "closed_bar", label: "Closed-bar confirmation", status: "block", detail: "Last candle is still forming — a wick/mid-bar poke is not a trigger. Wait for the close." }
        : { id: "closed_bar", label: "Closed-bar confirmation", status: "pass", detail: "Signal is on closed bars only (forming candle dropped upstream)." });

    checks.push(windowCheck);

    const blocked = checks.filter((c) => c.status === "block");
    const sizing = riskPerUnit > 0 ? sizePosition(entry, riskPerUnit) : null;
    return {
        verdict: blocked.length ? "blocked" : "pass",
        checks,
        blockReasons: blocked.map((c) => `${c.label}: ${c.detail}`),
        entryWindow: window,
        sizing,
        source: SOURCE,
    };
}
