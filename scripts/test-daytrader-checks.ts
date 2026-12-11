/**
 * Unit checks for src/lib/ml/daytraderChecks.ts (day-trader-skill gate).
 * Run: node scripts/test-daytrader-checks.ts   (Node >= 22, type-stripping)
 */
import assert from "node:assert/strict";
import { evaluateDaytraderChecks, entryWindowStatus, sizePosition } from "../src/lib/ml/daytraderChecks.ts";

const TUE_1000_IST = new Date("2026-12-08T04:30:00Z"); // Tue 10:00 IST
const TUE_0920_IST = new Date("2026-12-08T03:50:00Z"); // Tue 09:20 IST (opening range)
const TUE_1510_IST = new Date("2026-12-08T09:40:00Z"); // Tue 15:10 IST (last 30m)
const SAT_1000_IST = new Date("2026-12-12T04:30:00Z"); // Sat 10:00 IST

const base = {
    side: "BUY" as const, entryPrice: 100, stopLoss: 95, takeProfit: 110, // R:R = 10/5 = 2.0
    atr: 6, assetType: "stock" as const, timeframe: "15m",
    vwap: 99, lastVolume: 1500, avgVolume20: 1000, now: TUE_1000_IST, lastBarClosed: true,
};
const byId = (r: ReturnType<typeof evaluateDaytraderChecks>, id: string) => r.checks.find((c) => c.id === id)!;

// 1. Clean BUY passes, sizing = min(1000/5=200, 25000/100=250) = 200, max loss 1000
{
    const r = evaluateDaytraderChecks(base);
    assert.equal(r.verdict, "pass", JSON.stringify(r.checks));
    assert.equal(byId(r, "reward_risk_floor").status, "pass");
    assert.deepEqual([r.sizing!.units, r.sizing!.maxLossAtStop, r.sizing!.positionValue], [200, 1000, 20000]);
}

// 2. R:R under 1.5 blocks — no confluence bypass exists in the gate at all
{
    const r = evaluateDaytraderChecks({ ...base, takeProfit: 106 }); // RR = 6/5 = 1.2
    assert.equal(r.verdict, "blocked");
    assert.equal(byId(r, "reward_risk_floor").status, "block");
    assert.match(r.blockReasons.join(" "), /under the 1\.5 floor/);
}

// 3. Stop inside the noise band (< 0.5xATR) blocks (trader-exit)
{
    const r = evaluateDaytraderChecks({ ...base, stopLoss: 98.5, takeProfit: 103 }); // risk 1.5 vs ATR 6
    assert.equal(r.verdict, "blocked");
    assert.equal(byId(r, "stop_distance").status, "block");
}

// 4. No stop on the correct side blocks (trader-risk stop_required)
{
    const r = evaluateDaytraderChecks({ ...base, stopLoss: 101 });
    assert.equal(byId(r, "stop_required").status, "block");
}

// 5. Extended chase: price 3xATR above VWAP blocks
{
    const r = evaluateDaytraderChecks({ ...base, vwap: 80 }); // (100-80)/6 = 3.33
    assert.equal(byId(r, "extended_from_vwap").status, "block");
}

// 6. Opening-range window blocks fresh stock intraday entries; crypto unaffected
{
    assert.equal(entryWindowStatus("stock", "15m", TUE_0920_IST), "opening_range");
    assert.equal(entryWindowStatus("crypto", "15m", TUE_0920_IST), "open_24x7");
    const r = evaluateDaytraderChecks({ ...base, now: TUE_0920_IST });
    assert.equal(r.verdict, "blocked");
    assert.equal(byId(r, "entry_window").status, "block");
}

// 7. Last-30-minutes window blocks; weekend warns only
{
    assert.equal(entryWindowStatus("stock", "15m", TUE_1510_IST), "late_window");
    assert.equal(entryWindowStatus("stock", "15m", SAT_1000_IST), "market_closed");
    const sat = evaluateDaytraderChecks({ ...base, now: SAT_1000_IST });
    assert.equal(byId(sat, "entry_window").status, "warn");
    assert.equal(sat.verdict, "pass");
}

// 8. Daily horizon ignores the intraday window
assert.equal(entryWindowStatus("stock", "1d", TUE_0920_IST), "daily_horizon");

// 9. Fresh price beyond invalidation blocks; fresh price that kills R:R blocks
{
    const beyond = evaluateDaytraderChecks({ ...base, freshPrice: 94 });
    assert.equal(byId(beyond, "fresh_price_recheck").status, "block");
    const moved = evaluateDaytraderChecks({ ...base, freshPrice: 104 }); // eff RR = (110-104)/(104-95)=0.67
    assert.equal(byId(moved, "fresh_price_recheck").status, "block");
}

// 10. Forming candle never confirms (trader-entry)
{
    const r = evaluateDaytraderChecks({ ...base, lastBarClosed: false });
    assert.equal(byId(r, "closed_bar").status, "block");
}

// 11. HOLD: verdict pass, no sizing, window still reported
{
    const r = evaluateDaytraderChecks({ ...base, side: "HOLD", stopLoss: 100, takeProfit: 100 });
    assert.equal(r.verdict, "pass");
    assert.equal(r.sizing, null);
}

// 12. Sizing: position cap binds when the stop is very tight
{
    const s = sizePosition(1000, 2); // byRisk 500, byCap floor(25000/1000)=25
    assert.equal(s.units, 25);
    assert.equal(s.bindingLimit.includes("position cap"), true);
}

console.log("daytraderChecks: all 12 test groups passed");
