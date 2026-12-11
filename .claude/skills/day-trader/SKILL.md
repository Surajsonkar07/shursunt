---
name: day-trader
description: >-
  ShursunT day-trader accuracy gate, adapted from Jakeschincariol/day-trader-skill
  (MIT). Use whenever changing signal accuracy, entry timing, stop/target,
  reward:risk, position sizing examples, or signal downgrade rules in this repo.
  IST/NSE + crypto adaptation of trader-entry, trader-risk, trader-budget,
  trader-exit and trader-scanner. Analysis only — never place orders.
---

# day-trader (ShursunT adaptation)

Source pack: `github.com/Jakeschincariol/day-trader-skill` (MIT, upstream commit
`3d0f4ef`). Pristine copies of the five relevant skills live in
`skills/day-trader-skill/` (LICENSE.upstream included). This project skill is the
adaptation layer: upstream rules were written for US day trading via Claude +
Alpaca brackets; ShursunT is a web analysis terminal for NSE + crypto, so only
the accuracy rules were ported — **the broker/order-placing skills
(trader-broker, trader-pelosi) were deliberately not added.**

## Rules (implemented)

| Upstream rule | ShursunT implementation |
| --- | --- |
| trader-risk: stop required | `evaluateDaytraderChecks` — `stop_required` blocks a directional call with no usable invalidation |
| trader-risk: R:R floor, no bypass | `reward_risk_floor` — R:R ≥ 1.5 or the signal is held to HOLD. The old "high confluence may skip the floor" bypass in the predict route was removed |
| trader-risk/budget: re-measure from fresh price | `fresh_price_recheck` — risk recomputed at the higher (long) / lower (short) of plan vs fresh price; blocks if price already crossed invalidation or R:R collapses |
| trader-exit: refuse noise-tight stops | `calculateRiskReward` widens any stop closer than 0.75×ATR to that floor before R:R is computed; `stop_distance` blocks < 0.5×ATR |
| trader-entry: closed bars only | Route already drops the forming candle (`dropFormingCandle`); gate reports it as `closed_bar` |
| trader-entry: no entries before/after window | IST adaptation in `entryWindowStatus`: intraday stock signals blocked 09:15–09:30 (opening range forming) and 15:00–15:30 (last 30 min); crypto 24×7 and 1d/1w horizons exempt; weekends warn only |
| trader-entry/scanner: don't chase | `extended_from_vwap` blocks a call > 2.5×ATR from VWAP in the trade direction (warn > 1.8×) |
| trader-entry: volume confirmation | `volume_confirmation` warns when the trigger bar is < 0.8× the 20-bar average |
| trader-budget: size from the stop | `sizePosition` — illustrative example (₹1,00,000 capital, 1% risk, 25% position cap) attached to every directional response as `daytrader.sizing` |

Code: `src/lib/ml/daytraderChecks.ts` (production gate, wired in
`src/app/api/predict/route.ts`, typed in `src/lib/market/signal.ts`) and the
python mirror `ai_engine/src/daytrader_checks.py` (wired in
`ai_engine/src/ensemble.py`, also replacing its previously hardcoded
`risk_reward_ratio: 2.0` with the real ratio).

## Never do

- Never add order placement, broker credentials, or leverage/short-selling
  execution — ShursunT is analysis-only by design (see site disclaimer).
- Never loosen a block to make a signal pass; fix the stop/target/RR instead.
- Never bypass the R:R floor for high confluence, and never move an invalidation
  after the fact to rescue a call.
- A PASS means "allowed to show as a research signal", never a recommendation.

## Verify

```bash
node scripts/test-daytrader-checks.ts        # TS gate, 12 groups
py ai_engine/test_daytrader_checks.py        # python mirror, 8 groups
npx tsc --noEmit                             # typecheck (after npm ci)
```

See `docs/day-trader-integration.md` for the full before/after behaviour list.
