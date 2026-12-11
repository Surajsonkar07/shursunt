# DayTrader skill integration — what changed and why

Upstream: [Jakeschincariol/day-trader-skill](https://github.com/Jakeschincariol/day-trader-skill)
(MIT, commit `3d0f4ef`). Relevant skills copied into `skills/day-trader-skill/`
with the upstream license (`LICENSE.upstream`): trader-entry, trader-risk,
trader-budget, trader-exit, trader-scanner. The project-level skill file is
`.claude/skills/day-trader/SKILL.md`.

## Why only these five

The upstream pack also ships trader-broker (places Alpaca orders), trader-pelosi
(US congressional disclosures), trader-timemachine, trader-analyst, trader-news
and trader-alerts. ShursunT is an **analysis-only** terminal (no broker link by
design — see the site's own disclaimer), so order execution was excluded on
purpose. The five copied skills are the ones whose *rules* make signals more
accurate, and those rules are now enforced in production code:

## Accuracy changes (behaviour before → after)

1. **R:R floor has no bypass anymore.**
   Before: `R:R < 1.5` only held a signal back when confluence was below
   QUINTUPLE — a strong model vote could push through a bad reward:risk trade.
   After: trader-risk's rule applies flat — R:R ≥ 1.5 or HOLD, with the reason
   recorded in `downgrade_reason` and the full report in `daytrader.checks`.

2. **Stops can no longer sit inside the noise.**
   Before: `calculateRiskReward` picked the *tighter* of the ATR stop and the
   nearest S/R stop, which could be a hair below price — tiny "risk", inflated
   R:R, stopped out by normal wiggle.
   After: any stop closer than 0.75×ATR is widened to that floor before R:R is
   computed (trader-exit's "too tight to survive the spread" refusal), and the
   gate blocks anything still under 0.5×ATR.

3. **Fresh-price recheck.**
   Before: R:R was measured only at the last closed bar's price.
   After: if the caller supplies a fresh price, risk is re-measured from the
   worse side (higher entry for a long). If price already crossed the
   invalidation, or the move has mostly happened (R:R at fresh price < 1.5),
   the signal is stale and held back — trader-risk/trader-budget's core rule.

4. **No chasing extended moves.**
   Before: a BUY could fire with price stretched far above VWAP after the move.
   After: > 2.5×ATR from VWAP in the trade direction blocks ("wait for a
   pullback", trader-entry/scanner), > 1.8×ATR warns.

5. **Intraday entry windows (IST).**
   Before: intraday stock signals fired even in the first minutes of the
   session and the closing minutes.
   After: 09:15–09:30 IST (opening range forming) and 15:00–15:30 IST (last
   30 minutes) block fresh intraday BUY/SELL calls on stocks; crypto (24×7)
   and 1d/1w horizons are exempt; weekends/off-hours warn in the report.
   US session times from upstream were adapted to NSE hours — upstream
   no_entries_before 09:45 ET / no_entries_after 15:30 ET.

6. **Every directional signal now carries example sizing.**
   `daytrader.sizing`: units for a ₹1,00,000 illustrative account at 1% risk
   per trade, capped at 25% position value, naming the binding limit
   (trader-budget). Educational only — ShursunT holds no user capital.

7. **Python engine honesty fix.**
   `ai_engine/src/ensemble.py` returned a hardcoded `risk_reward_ratio: 2.0`.
   It now returns the real ratio after the same min-stop widening, runs the
   same gate (`daytrader` field), and holds Buy/Sell → Hold when blocked.

## What did not change

- Model votes, regime filter, MTF, sentiment, volume and backtest logic are
  untouched; the gate only *holds back* calls that break day-trade rules and
  explains why in `daytrader.checks[]` + `downgrade_reason`.
- Closed-bar discipline was already upstream (`dropFormingCandle`); the gate
  now surfaces it as an explicit check.
- No broker, no orders, no leverage — analysis only, as before.

## Verify

```bash
node scripts/test-daytrader-checks.ts   # TS gate — 12 groups
py ai_engine/test_daytrader_checks.py   # python mirror — 8 groups
npx tsc --noEmit                        # after npm ci
```
