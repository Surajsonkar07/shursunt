# ShursunT — market analysis terminal

ShursunT is a Next.js app for analysing Indian equities (NSE/BSE), crypto, IPOs and mutual funds.
It shows live prices and candlestick charts, runs an eight-model signal engine that explains its
BUY / SELL / HOLD call, tracks IPO subscription and listing returns, and computes fund returns from
official NAV history. An optional Python engine (`ai_engine/`) adds LSTM + XGBoost + OpenCV analysis.

**Analysis only.** The app never connects to a broker, places orders or moves money. Nothing in it is
investment advice.

Design rules (palette, type, motion, states) are in [DESIGN.md](DESIGN.md).

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in the values you have
npm run dev                  # http://localhost:3000
```

Production: `npm run build && npm start`. The service worker is only registered in production builds.

Optional Python engine (crypto pairs only):

```bash
cd ai_engine
pip install -r requirements.txt
python main.py               # FastAPI on http://localhost:8000
```

Point the app at it with `AI_ENGINE_URL` if it runs elsewhere. When it is off, the status menu
says so and signals use the built-in TypeScript models only.

## Environment variables

Nothing is strictly required: without any keys the app runs in **local/guest mode** with live market
data, charts, signals, IPOs and funds. Keys switch on accounts and the extras below.

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accounts, synced watchlist, saved signal history, wider NSE universe cache |
| `SUPABASE_SERVICE_ROLE_KEY` | Sign-up OTP flow, admin console, server-side signal saving, cron jobs |
| `MAILJET_API_KEY`, `MAILJET_SECRET_KEY`, `MAILJET_SENDER_EMAIL` | Emailing the six-digit sign-up code |
| `OPENROUTER_API_KEY` | AI picks written by a language model (otherwise a rule-based screen is shown) |
| `CRON_SECRET` | Required in production for `/api/sync`, `/api/cron/ingest`, `/api/cron/weekly-session` |
| `ADMIN_EMAILS` | Comma-separated emails treated as admins (in addition to `app_metadata.role = "admin"`) |
| `AI_ENGINE_URL` | Python engine address (default `http://localhost:8000`); `AI_ENGINE_TIMEOUT_MS`, `AI_ENGINE_BLEND_TIMEOUT_MS` tune timeouts |
| `INDIAN_API_KEY` | Optional — only used by `/api/proxy` and the legacy scripts |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL for metadata, sitemap and robots |
| `NEXT_PUBLIC_GUEST_MODE` | Set to `off` to require sign-in for the terminal |
| `NEXT_PUBLIC_SALES_EMAIL` | Address behind "Contact us to upgrade" on the plans page |

Supabase tables and policies are in `src/supabase/*.sql` and the root `supabase_*.sql` files.
Create an admin with `npx tsx --env-file=.env.local scripts/create-admin.ts` (sets `app_metadata.role`).

## Data sources

| Data | Source | Key? |
|---|---|---|
| NSE quotes (NIFTY 50 live) and indices | Yahoo Finance via `yahoo-finance2` | no |
| Wider NSE universe | Supabase `indian_stocks` (filled by `/api/sync` / `scripts/seed-stocks.ts`) | Supabase |
| Crypto prices, sparklines | CoinGecko | no |
| Candles | Binance (crypto), Yahoo Finance (stocks, crypto fallback) | no |
| IPO board | Groww IPO page → last good fetch → Supabase `ipos` → labelled Sept 2026 snapshot | no |
| Mutual funds | AMFI NAV history via mfapi.in | no |
| Headlines + sentiment | Moneycontrol and Economic Times RSS | no |

When a source fails the UI says which one and what still works; fallbacks are always labelled.

## Features

- [x] Landing page with a live board (indices, top coins, NSE movers), signal method and coverage
- [x] Sign in, sign up with emailed six-digit code, forgot / reset password
- [x] Guest mode — use the terminal without an account (watchlist in the browser, signals not saved)
- [x] Overview: indices with day range, NIFTY 50 / BANK / BTC / ETH chart, NSE breadth and movers, latest signals, watchlist, crypto movers, open IPOs, scored headlines
- [x] Screener across NSE and crypto: sort, filter, gainers/losers/most active, pagination, star to watch
- [x] NSE and crypto desks with market-cap heatmaps and summary stats
- [x] Instrument page: live quote, candlestick chart (15m–1W) with volume, key figures, one-click signal with its levels drawn on the chart, related headlines
- [x] **Trader desk** (`/expert`): one instrument worked through like an experienced trader would — 20 weighted checks (EMA 9/21/50/200 stack, EMA 9×21 cross, EMA 50 slope, Supertrend, Ichimoku, ADX/DI, RSI, MACD, Stochastic RSI, RSI divergence, Bollinger squeeze, volume, OBV, VWAP, swing structure, 20-bar breakout, support/resistance, Fibonacci, signal candles), higher-timeframe alignment, **BTC/ETH influence on other coins** (correlation, lag, beta, relative strength; NIFTY 50 / NIFTY BANK for stocks), trader's veto rules, a final STRONG BUY / BUY / HOLD / SELL / STRONG SELL call with buy/sell zone, invalidation, two objectives and reward/risk, a price projection band, a walk-forward check of the score on that instrument, position sizing, written notes, and an optional AI second opinion
- [x] Signals: run the eight-model confluence engine on any symbol and horizon, full report (model votes, indicators, levels, sentiment, patterns, past hit rate), a candle-by-candle forecast graph at finer granularity than the horizon (e.g. a 4h horizon drawn as 16×15m green/red candles with a ±1σ band — see `src/lib/ml/forecast.ts`) with a candle-size selector (5m–1d, limited to ≤ horizon / ≤96 candles; switching rebuilds only the path via `/api/forecast`), a walk-forward backtest of the core models on the instrument's own closed bars (per-model hit rates + confidence calibration, net-of-costs hit rates, ADX-regime splits, sample-shrunk calibrated confidence, and split-half **learned model weights** that are only applied live when they beat the fixed weights on the held-out second half), a Trader-desk agreement flag, data-quality and history warnings, chart with target / objective / invalidation lines, day-by-day signal log with re-run, deep links (`/predictions?predict=BTC&type=crypto&timeframe=4h`). Accuracy audit and known limits: [docs/ACCURACY_AUDIT.md](docs/ACCURACY_AUDIT.md)
- [x] Python engine panel: status, start instructions, direct LSTM + XGBoost + OpenCV run
- [x] AI picks: ten-instrument research shortlist from live data via OpenRouter, or a transparent rule-based screen without a key
- [x] Watchlist: synced (signed in) or local (guest), live prices, change since added, chart, run signal, remove
- [x] IPO desk: open / upcoming / listed / closed, mainboard vs SME, search, details with lot cost, subscription, listing return and a heuristic listing outlook
- [x] Mutual funds: search every AMFI scheme, NAV chart, 1M/6M/1Y/3Y/5Y returns, volatility, max drawdown, stability score
- [x] Journal (blog) with article pages, linked coin pages
- [x] Coin price pages (`/price-prediction/[coinId]`) for SEO with chart and "analyse" link
- [x] Settings: profile, theme, language (English, हिन्दी, Español), password reset, service status
- [x] Plans page (upgrades by email; no online checkout yet)
- [x] Admin console: list users, grant/revoke admin, delete user (server-verified)
- [x] Data-feed status menu, NSE session clock, command palette (Ctrl/Cmd K or `/`)
- [x] Light, dark and system themes; mobile layout with bottom tab bar; installable PWA with offline page

## Project layout

```
src/app/[locale]/(protected)/   terminal pages (overview, market, signals, …)
src/app/[locale]/               landing, auth, blog, coin pages
src/app/api/                    route handlers (quotes, candles, indices, expert, predict, engine, ipo, funds, news, top-picks, status, sync, cron, auth, admin)
src/lib/market/                 data layer: quotes, candles, indices, IPO, funds, engine client, status
src/lib/ml/                     TypeScript models used by /api/predict
src/lib/ta/                     indicator maths and the trader-desk engine (pure functions, unit-tested)
src/components/                 shell, terminal primitives, feature components
src/sw/sw.ts                    service worker (Serwist)
ai_engine/                      Python FastAPI engine
scripts/                        seeding, diagnostics, icon generation
```

## Scripts

- `npm run dev` / `build` / `start` / `lint`
- `npm test` — Playwright (`tests/`). Against a running production server: `PW_BASE_URL=http://localhost:3047 npx playwright test` (uses your installed Chrome; desktop + Pixel 7 projects, 60 tests incl. indicator maths, the trader-desk engine and signal vote counting)
- `node scripts/generate-icons.mjs` — regenerate PWA icons from the logo mark
- `npm run db:sync-crypto`, `npm run predict-pro`, `npm run predict-stock-pro` — maintenance jobs (need `.env.local`)

## Verification (12 Nov 2026)

Production build (`next build`, Next 16.4.6) passes; `tsc --noEmit` clean; ESLint 0 errors (warnings remain in
the legacy ML / ingestion code). Checked in a browser at 1440 px and 390 px, light and dark: landing, sign-in,
guest entry, overview, screener, crypto desk, instrument page, signals (NSE + crypto runs, deep link), watchlist,
IPO desk, mutual funds, AI picks, journal, coin page, 404. Live data from Yahoo Finance, CoinGecko, Binance,
Groww, mfapi.in and the RSS feeds was confirmed working.

Playwright: 60/60 pass (13 Nov 2026, incl. Trader desk and signal vote-counting tests) on desktop and mobile Chrome (auth flow, guest mode, screener filter, watchlist,
no horizontal scroll, 404, PWA files, admin/sync/proxy security).

Lighthouse 12, mobile preset, production build (on a heavily loaded machine; performance varies run to run):

| Page | Perf | A11y | Best practices | SEO | LCP observed / simulated |
|---|---|---|---|---|---|
| Landing | 81 | 100 | 100 | 100 | 0.4 s / 3.9 s |
| Sign in | 82 | 100 | 100 | 100 | 0.1 s / 3.4 s |
| Journal | 73 | 100 | 100 | 100 | 0.8 s / 4.8 s |
| Overview | 67 | 100 | 93* | 100 | 0.4 s / 3.9 s |
| Screener | 68 | 100 | 93* | 100 | 0.5 s / 4.3 s |
| Signals | 70 | 100 | 96 | 100 | 0.5 s / 3.9 s |

\* Lighthouse can only send the guest cookie as a raw header the page script cannot read, which causes a
hydration warning that real browsers do not hit (verified with Playwright using a normal cookie).
The performance target of 90 is not met under simulated slow-4G: the remaining cost is mostly the
React/Next.js framework bundle (~250 KB compressed) parsed on a throttled CPU.

Known limits:

- The first signal after a server start takes ~45 s (TensorFlow.js loads and the chart-pattern CNN trains, capped
  by `CNN_TRAIN_BUDGET_MS`); later runs take ~6 s. Installing `@tensorflow/tfjs-node` would speed this up.
- Free OpenRouter models are slow and inconsistent; when they miss the 55 s budget the AI picks page shows the
  labelled rule-based screen.
- The service worker is generated and valid but could not be registered inside the in-app test browser (it blocks
  service workers); verify installability in Chrome.
- If `@swc/core` 1.16+ fails with a native-binding cache ACL error on Windows, keep the `overrides` pin in
  `package.json` (`@swc/core` 1.15.11).

## How the Trader desk decides

1. **Chart score (−100…+100):** each of the 20 checks votes between −1 and +1 and carries a weight
   (trend 37, momentum 22, structure 18, volume 12, signal candle 6, volatility 5). The score is the weighted average.
2. **Context:** the chart counts for about 60%, the higher timeframes 25% and the market leaders up to 15%
   (scaled by how strongly the instrument actually correlates with them; BTC and indices are treated as leaders themselves).
3. **Call:** BUY from +18, STRONG BUY from +45, mirrored for SELL; otherwise HOLD.
4. **Vetoes** that grade a call down one notch: no trend plus a Bollinger squeeze, trading against the higher timeframes,
   trading against a strongly correlated leader, or less than one unit of risk before the next support/resistance.
5. **Plan:** stop behind the last swing / EMA 21 (1–2.5 ATR), objectives at the next levels or 1.5R / 3R.
6. **Honesty check:** the chart score is replayed bar by bar over that instrument's recent history and compared with
   the baseline; the result is shown and feeds the conviction figure. No fundamentals, news or order flow are used.
