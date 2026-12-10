# Accuracy audit & end-to-end verification — 9 Dec 2026

Scope: the Signals engine (`POST /api/predict`, `/en/predictions`), the Trader desk
(`GET /api/expert`, `/en/expert`), shared candle/indicator code, and a new forecast-graph
feature. Everything below was verified by running the app, not by reading alone.

## 1. End-to-end results (this audit)

| Check | Result |
|---|---|
| `next build` | ✅ passes |
| `tsc --noEmit` | ✅ clean |
| ESLint (whole repo) | ⚠️ 315 errors / 131 warnings — almost all pre-existing in legacy ML/dead files; **0 errors in every file touched by this change** |
| Playwright full suite (chromium, vs prod server) | ✅ **43/43 pass** (incl. 9 new forecast tests) |
| Playwright `ta` + `forecast` (mobile-chrome) | ✅ 27/27 pass |
| Live `POST /api/predict` BTC 4h (cold) | 200 in ~30 s (first run trains the CNN; warm runs ~2–17 s) |
| Live `POST /api/predict` RELIANCE 1d | 200 in ~2 s |
| Live `GET /api/expert` BTC 4h | 200, verdict + 20 concepts + plan |
| Browser E2E (guest deep-link `/predictions?predict=BTC&type=crypto&timeframe=4h`) | ✅ forecast graph renders; signal saved to the log |

Live BTC example after fixes: HOLD, 36–44% confidence, models 2 agree / 0 against / 5 neutral,
forecast = **16 × 15m candles, 8 green / 8 red**, ending exactly on the model target.
RELIANCE 1d: SELL, forecast = **24 × 1h candles, 10 green / 14 red**, endpoint error 0%.

## 2. What was wrong, and what is now fixed

### Signals engine (`/api/predict`)
1. **The "LSTM" was never trained.** `sequencePrediction()` called a sync fallback
   (momentum heuristic); the real TensorFlow LSTM (`asyncSequencePrediction`) was imported
   but never called, yet the UI showed it as an LSTM voting at up to 85% confidence.
   → Now honestly labelled ("Sequence model — momentum heuristic, TF LSTM not trained on
   this route", `models.lstm.engine = "heuristic-fallback"`). Training the real LSTM here
   is still on the backlog (§4) because cold training risks the 60 s route limit.
2. **The pattern CNN learned tautologies.** `labelWindow()` labelled a window by its *own*
   internal return ("this window rose → UPTREND") and trained the CNN to rediscover that
   from the same window. It described the past; it predicted nothing.
   → Labels are now **predictive**: what the next ≤5 bars did after the window. Training
   windows use only historical futures that exist in the dataset; the live window has none.
3. **Tree model featured raw price levels.** `ema9/12/21/50`, raw `atr14` entered the forest
   unnormalised, so splits like "ema50 < 2410" memorised one price regime.
   → Features now enter as ratios (`ema9/ema21 − 1`, `atr14/ema50`, …).
4. **OOB accuracy counted every neutral label as a correct guess** (`|| Y === 0`), inflating
   the reported accuracy that feeds confidence.
   → Neutral labels are excluded from OOB entirely.
5. **Silent timeframe swaps.** The Yahoo fallbacks in both fetchers always fetched **1d**
   bars regardless of the requested horizon, so a "4h prediction" could silently be a daily
   model. → Fallbacks now honour the timeframe (4h/8h/12h aggregate hourly bars), and the
   crypto path goes through the shared candle layer (Binance → Yahoo) at the right interval.
6. **Every indicator included the still-forming candle.** RSI/MACD/VWAP on a partial bar
   flicker tick-by-tick; the same signal flips minutes apart.
   → Signals and Trader-desk inputs now drop the forming bar (`dropFormingCandle`), with a
   session-aware rule for NSE daily/weekly bars (15:30 IST close, not UTC midnight).
7. **Win-rate feedback loop was dead.** `resolveExpiredPredictions()` only wrote
   `outcome = 'PENDING'` forever and was never even called, so `was_correct` stayed empty
   and the per-asset confidence correction was always 0.
   → It now grades expired rows against the actual 1h close at expiry (BUY/SELL → WIN/LOSS,
   HOLD → `NO_TRADE`, excluded from win-rate), and it is wired into `/api/cron/ingest`.
   Needs the `outcome`/`was_correct` columns from the SQL in `src/lib/outcomeTracker.ts`.
8. **Hardcoded fake sentiment key.** A CryptoPanic token was committed in source (line 51 of
   `sentiment.ts`); it 401s, so crypto sentiment was permanently the neutral fallback while
   still reporting 30% "confidence". → Token now comes from `CRYPTOPANIC_TOKEN` env; without
   a real key the caller falls back explicitly. `NEWSAPI_KEY`/`CRYPTOPANIC_TOKEN` added to
   `.env.example`.

### Indicator maths (`src/lib/ml/features.ts`) — duplicated, divergent copies of `lib/ta`
9. **Supertrend was fake** (close vs today's band midpoint — always just "close vs hl2").
   → Proper trailing-stop Supertrend (same algorithm as the tested `lib/ta` version).
10. **Ichimoku cloud was unshifted** (today's Tenkan/Kijun used as today's cloud).
    → Senkou spans now use values from 26 bars ago, projected forward.
11. **RSI was a plain last-14 average**, not Wilder's smoothing. → Wilder over the full series.
12. **EMA seeded from a mid-series value** instead of the standard SMA seed. → Fixed.
13. **`price_momentum_1h/4h/1d` hardcoded 15/60/240 bars** — mislabelled for almost every
    timeframe. → Now explicitly 5/20/60-bar returns.

### Feature: forecast graph (the "number → graph" request)
`src/lib/ml/forecast.ts` + `ForecastChart` in the signal report. A horizon is drawn at finer
granularity aimed at ~16 steps: **4h → 16×15m**, 1h → 12×5m, 1d → 24×1h, 15m → 15×1m, 5m → 5×1m.
Method (documented in the UI): endpoint = engine target (clamped to ±2σ of horizon vol),
drift damped 0.9^t, EMA21-mean-reversion + RSI-extreme fade bend the path into pullbacks,
small deterministic ±0.35σ step wiggle keeps weak drifts two-way (green/red), endpoint
correction then pins the final close exactly to the target, wicks from recent median wicks,
band = ±0.85σ cumulative widening with √t, per-step confidence fading with distance.
Step candles are fetched **in parallel** with the main data (closed bars only, ≥90 required,
otherwise an explicit "forecast unavailable" reason instead of a fake graph).

## 3. Honest limits that remain (read before trusting any number)

- **Confidence is not calibrated.** It is a weighted average of model confidences plus
  hand-set bonuses (±30 confluence, +10 S/R events, …), clamped to 30–92%. "70%" does **not**
  mean the call wins 70% of the time. The Trader desk is better (it backtests its own score
  per instrument and adjusts), but the Signals page has no such loop — see §4 P0-1.
- **The two pages can disagree.** Signals (ML ensemble) and Trader desk (20 rule checks)
  are independent engines. Live BTC: Signals HOLD/MIXED vs desk tech-score +30 → blended −1
  HOLD. Pick one source of truth per decision (§4 P0-4).
- **No model here is trained on the requested horizon end-to-end.** The forest labels the
  *next one candle* of the fetched timeframe (correct only because fetch now honours the
  timeframe); the ensemble is hand-weighted rules; the CNN predicts the next ≤5 bars.
  The "4h prediction" is really "next 4h bar, given rules tuned by eye".
- **`predicted_price` is a constructed number**, `direction × confidence × volatility/50`,
  scaled/clamped for the graph — not a regression output. Treat the graph's endpoint as
  "model target", not a forecast made by a fitted model.
- **Cold-start latency**: first `/api/predict` after a restart retrains the CNN (~30–50 s,
  near the 60 s cap). On serverless this can time out; the cache is per-process memory.

## 4. Recommended updates, prioritised (the "make it accurate" backlog)

### P0 — measurement before tuning (nothing is "perfect" until it is measured)
1. **Walk-forward evaluation harness for the Signals engine**, mirroring the Trader desk's
   backtest: replay the exact `generatePrediction` logic bar-by-bar (no look-ahead), bucket
   by confidence decile, and publish hit-rate + average forward return per bucket. Then
   **calibrate** confidence (isotonic/Platt) so 70% actually means ~70%.
2. **Grade every prediction automatically** (done in code now — §2.7; just ensure the cron
   runs and the SQL columns exist), then feed per-model hit rates back as **learned weights**
   instead of the fixed 20/17/15/15/13/10/7/3 split. Drop or down-weight models that
   underperform the baseline on that asset class.
3. **Label every model by the true horizon**: forest/CNN/LSTM targets should be the return
   *over the requested horizon* (with a purge/embargo gap in training), not next-bar moves.
4. **One engine, one verdict**: make Signals consume the Trader-desk score (or vice versa)
   and show the other as supporting detail. Two contradictory hero numbers destroy trust.
5. **Closed-bars everywhere + bar-close timestamping** (done for inputs; extend to the
   historical chart overlays and the Python engine payload).

### P1 — model quality
6. Train the real LSTM on a schedule (offline job writing weights to `prediction_models`),
   load-serve instead of train-per-request; add `@tensorflow/tfjs-node` if CPU training must
   stay in-process. Same for the CNN: train offline, version the weights, seed the RNG.
7. Replace hand-rolled boosting with a maintained implementation (or keep the forest but
   add proper validation: purged time-series CV, class-balance, calibrated probabilities).
8. Fix the remaining `features.ts` divergences by **deleting the duplicate indicator code**
   and reusing `src/lib/ta/indicators.ts` (tested) in the ML path — one maths implementation.
9. Session-aware indicators for NSE: VWAP anchored to the 09:15 IST session (not last-50-bars),
   gap handling at open, no overnight bars in intraday momentum features.
10. Costs in every backtest: fees + slippage + (for crypto) funding; a 55% hit rate at
    0.8R after costs is a losing system and must say so.

### P2 — "little conditions" worth adding (each must be backtested before enabling)
11. **Event blackout**: earnings/result days, RBI/Fed events, and (crypto) CPI — widen stops
    or force HOLD in a window around them.
12. **Open-drive filter (NSE)**: no signals in the first 15 min after a gap-up/gap-down open
    until the opening range forms; require the 09:15–09:30 range to break with volume.
13. **Correlation/leader veto on Signals** (already in the Trader desk): suppress longs on
    alts when BTC is in a confirmed downtrend and correlation ≥ 0.6; same for NIFTY on stocks.
14. **Liquidity/spread gate**: skip instruments whose 20-bar median volume or typical spread
    makes the modelled R:R unreachable after costs.
15. **Volatility-percentile regime**: replace the binary ADX<20 choppy block with ATR-percentile
    bands (contracting vol → breakout-only mode; expanding vol → size-down), backtested per band.
16. **News recency + source quality**: weight sentiment by article age and outlet; drop the
    keyword substring scorer for a small lexicon model with negation handling.
17. **Remove dead engines**: `src/lib/prediction.ts` (Synaptic) and `stockPrediction.ts`
    (TF) are referenced only by legacy scripts and marked deprecated; delete them and the
    `predict-pro` npm scripts, plus root `test_prediction.*` scratch files.

### P3 — robustness/perf
18. Cache CNN/LSTM weights across restarts (object storage/DB blob); move `/api/predict`
    training off the request path entirely (precompute on cron, serve in ms).
19. Add timeouts to every upstream fetch (Binance direct fetch previously had none) and a
    circuit-breaker so one slow feed can't eat the 60 s budget.
20. Persist the forecast path with each saved signal so history rows can be graded
    candle-by-candle (did price stay in band? endpoint hit?) — the forecast curve becomes
    an evaluable prediction, not just a picture.

## 5. How to run / verify

```bash
npm run build && npm start          # production server (this audit used :3047)
npx playwright test                 # full suite (PW_BASE_URL=http://localhost:3047 for a running server)
npx playwright test tests/forecast.spec.ts tests/ta.spec.ts
curl -X POST localhost:3047/api/predict -H 'Content-Type: application/json' \
  -d '{"symbol":"BTC","type":"crypto","timeframe":"4h"}'   # → prediction.forecast.candles (16 × 15m)
```

Deep link that renders the forecast graph: `/predictions?predict=BTC&type=crypto&timeframe=4h`.

## 6. Round 2 (10 Dec 2026) — implemented accuracy upgrades

Verified again end-to-end (build ✅, tsc ✅, Playwright **49/49 chromium**, 33/33 unit incl.
9 forecast + 6 new backtest tests, live BTC/RELIANCE runs, browser screenshot).

1. **Walk-forward backtest in every Signals report** (`src/lib/ml/backtest.ts`). The four
   deterministic core models (technical ensemble, sequence, S/R, volume — the S/R analyzer
   was moved to `src/lib/ml/supportResistance.ts` so live and backtest share one implementation)
   are replayed bar-by-bar on the instrument's own closed bars with the *same* weights the live
   engine uses (renormalised over the replayable subset; forest/CNN/sentiment/Python excluded
   and labelled as such). Output per signal: bars tested, BUY/SELL signal counts, hit rates,
   average forward returns, always-long baseline, per-model hit rates, and a **confidence
   calibration table** (bucket → realised hit rate). A no-look-ahead regression test proves
   truncating the series cannot change earlier evaluations.
   **Measured reality (10 Dec):** BTC 4h core BUY hit **40%**, SELL **48%**, baseline up 48% —
   i.e. no edge on recent BTC 4h bars, and calibration is flat (~44–50% in every bucket), so
   the displayed confidence is not yet calibrated. RELIANCE 1d: BUY 45% / SELL 50%. This is
   the honest baseline every further tuning must beat.
2. **Engine agreement flag.** `/api/predict` now also runs the Trader desk in parallel
   (9 s budget) and reports `expert` verdict + `engines_agree` (true/false/null). Live proof:
   RELIANCE 1d — Signals SELL 65% vs Trader desk BUY (+30) → report says **DISAGREE**.
   BTC 4h — both HOLD → agree. One engine abstaining (HOLD) is reported as neither.
3. **Data-quality guardrails** (`data_flags`): gap-bar detection (>max(2%, 2.5×ATR) open-gap),
   thin/missing volume (>10% of last 100 bars), stale-feed flat bars. Informational only —
   they warn, they do not silently change the signal.
4. **CNN horizon coherence**: labels now use exactly the next bar (the true horizon) with a
   volatility-scaled threshold (median |bar return| × 1.5, clamped 0.1–2%) instead of a fixed
   1% or a 5-bar future.

### Still to do, in order (each step must beat the §6.1 measured baseline before shipping)
1. **Learned model weights**: accumulate graded outcomes (now resolving via cron) and replace
   the fixed 20/17/15/… weights with per-asset-class hit-rate weights; drop models that stay
   at/below baseline (on BTC 4h all four core models currently sit at 46–50%).
2. **Calibrated confidence**: fit the bucket→hit-rate mapping from backtest + graded outcomes
   (isotonic/Platt) and display the calibrated number; until then treat confidence as a
   relative strength score, not a probability.
3. **Costs in the backtest** (fees/slippage/funding) and a net-of-costs hit-rate/verdict.
4. **Offline training** for forest/CNN/LSTM with versioned weights (kills cold-start latency
   and per-request randomness); horizon-true labels (return over the requested horizon with
   purge/embargo) for all learned models.
5. **Single maths implementation**: delete `features.ts` duplicates, reuse tested
   `lib/ta/indicators.ts` in the ML path; session-anchored VWAP for NSE.
6. **Event/liquidity gates** (audit §4 P2) — only enable a gate if the backtest shows it
   improves net hit rate on held-out bars.
7. Persist forecast paths with saved signals and grade them (band coverage, endpoint error)
   so the graph itself becomes measurable.

## 7. Round 3 (10 Dec 2026) — chart times in local timezone

Forecast and historical chart axes previously showed **UTC** (a 00:30 IST candle was labelled
18:30), so a 4h forecast run at 12:30 AM appeared to cover 19:00–23:00. Both charts now use
`chartTickMarkFormatter` (`src/components/terminal/chartTime.ts`, lightweight-charts v5
`timeScale.tickMarkFormatter` + `localization.timeFormatter`) to label ticks in the viewer's
local timezone, and the forecast header spells the window out ("12:30 AM → 4:30 AM local").
Candles themselves remain UTC-anchored exchange bars; only labels changed. 15m/5m/1m boundaries
coincide in IST (30-min offset is a multiple of the step); hourly steps legitimately start at
:30 IST. Verified live at 00:31 IST: axis 00:30 / 02:30 / 04:00, caption 12:30 AM → 4:30 AM.
Suite: 53/53 chromium pass.

## 8. Round 4 (10 Dec 2026) — selectable forecast candle timeframe (5m–1d)

The forecast graph now has a **Candle size** selector (5m, 15m, 30m, 1h, 4h, 1d — only sizes
that fit the horizon are shown, max 96 candles: e.g. a 4h horizon offers 5m…4h, a 1d horizon
offers 15m…1d). Changing it calls the new lightweight `GET /api/forecast` (shared logic moved to
`src/lib/market/forecastService.ts`, also used by `/api/predict` for the auto plan) and rebuilds
only the path from the displayed target/confidence + closed candles at the chosen size — the
30 s analysis is **not** re-run (measured ~0.9 s server-side for BTC 4h→5m = 48 candles).
Verified in-browser: BTC 4h switched 15m → 5m live (48 candles, 12:45 AM → 4:45 AM local);
invalid combos (step > horizon) return HTTP 400. Suite: 59/59 chromium pass.

## 9. Round 5 (10 Dec 2026) — learned weights, net-of-costs, regimes, calibration

Measured-improvement loop added on top of §6 (no freehand tuning anywhere):

1. **Split-half learned weights** (`weightLearning` in `lib/ml/backtest.ts`): per-model hit
   rates are measured on the first half of the replay; bounded factors
   `exp(2·edge·shrink)` (edge = hit−50%, shrink by sample size, factor ∈ [0.3, 2.5], ≥40
   signals required) reweight the four core models (renormalised to the 0.63 core sum).
   Learned weights are applied live **only if they beat fixed weights by ≥1 pt on the
   untouched second half** (≥20 signals). Live proof 10 Dec: BTC factors 0.92–0.99, second
   half fixed 44% vs learned 44% → correctly **kept off**; RELIANCE same → kept off.
2. **Net-of-costs stats**: BUY/SELL net hit rates and side-aware net average returns after
   an assumed round-trip cost (crypto 0.10%, stocks 0.20%, labelled in the UI note).
   BTC live: BUY net −0.45%/trade, SELL net +0.07% — the gross hit rate alone was flattering.
3. **Regime-conditional hit rates**: directional stats split by ADX at the signal bar
   (trending >25 / ranging / choppy <20). BTC live: trending 42% (n=148), ranging 49%,
   choppy 52% — the "trend-following" core currently does worst exactly in trends.
4. **Calibrated core confidence**: the current bar's fixed-weight core confidence is mapped
   through the measured calibration buckets with sample-size shrinkage
   (`calibrateConfidence`) and shown as "historical hit rate ≈ X%". BTC live: ≈46%.
   Full-engine confidence is unchanged (different scale; both numbers are labelled).
5. **History warnings** (`data_flags`): regime-bucket hit <45% (n≥30) or signal-side hit
   ≥5 pts below baseline (n≥40) adds a plain-language caution. Informational only — the
   signal itself is never silently flipped by history stats.

Suite: 63/63 chromium pass (new tests pin net-cost identities, regime partitioning,
split-half invariants — including "applied ⇒ learned beat fixed by ≥1 pt" — and calibration
shrinkage). Remaining backlog unchanged apart from §6 items 1–2 now partially done:
apply calibration to the *displayed* full-engine confidence once graded outcomes (cron)
accumulate enough samples; costs are assumed constants until real fill data exists.
