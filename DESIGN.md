# ShursunT — design system

ShursunT is an analysis terminal for Indian equities, crypto, IPOs and mutual funds.
The interface is built like a market data terminal: dense, quiet, numbers first.
Colour is reserved for meaning (up, down, signal, warning). Decoration is close to zero.

## Identity

- **Idea:** "sodium lamp on graphite". A single warm amber light over cool dark surfaces,
  echoing the Solaris sun mark in the logo. In light mode it becomes ink on newsprint.
- **Voice:** short, factual labels. Say where a number comes from and how old it is.
  Never promise returns. Every signal is labelled as analysis, not advice.

## Colour (OKLCH, defined in `src/app/globals.css`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `0.985 0.004 85` warm paper | `0.165 0.008 255` graphite | page |
| `--surface` | `1 0 0` | `0.195 0.009 255` | panels |
| `--surface-2` | `0.965 0.005 85` | `0.225 0.01 255` | table headers, wells |
| `--foreground` | `0.22 0.012 255` | `0.93 0.006 85` | body text |
| `--muted-foreground` | `0.47 0.012 255` | `0.68 0.01 255` | labels (AA on surface) |
| `--border` | `0.9 0.006 85` | `0.29 0.01 255` | hairlines |
| `--primary` | `0.56 0.15 58` deep amber | `0.79 0.155 72` sodium amber | brand, focus, active nav |
| `--accent` | `0.5 0.1 220` slate teal | `0.76 0.1 210` ice teal | AI / model output |
| `--up` | `0.52 0.14 152` | `0.76 0.17 152` | gains, BUY |
| `--down` | `0.55 0.2 25` | `0.68 0.19 22` | losses, SELL |
| `--warn` | `0.62 0.14 75` | `0.8 0.14 85` | sample data, stale feed |

Dark values are tuned separately: chroma is lowered on large surfaces and raised on
small signal colours so green/red stay readable on graphite without glowing.

## Type

- **Display:** Bricolage Grotesque (variable, 600–800) — page titles, big numbers on the landing page.
- **UI:** IBM Plex Sans (400/500/600) — labels, body.
- **Data:** IBM Plex Mono (400/500/600) with `tabular-nums` — every price, %, quantity, time.

Scale (px): 11 · 12 · 13 · 14 · 16 · 20 · 24 · 32 · 48 · 64. Tables use 13, labels 11 uppercase
with 0.06em tracking, body 14.

## Shape & spacing

- 4px grid. Panel padding 12/16. Gaps 8/12/16/24.
- Radius: `--radius` 6px for panels, 4px for chips and inputs, full for status dots only.
- Panels are separated by 1px hairlines, not shadows. The only shadow is on floating layers
  (menus, sheets, command palette).

## Layout

- Desktop: 232px left rail (collapses to 64px icon rail), sticky top bar with index tape,
  NSE session clock, data-feed status, search (Ctrl/Cmd K), theme switch.
- Mobile (< 768px): compact top bar + bottom tab bar (Home, Markets, Signals, Watchlist, More).
  Tables become stacked rows; charts keep full width and a 280px height.
- Pages are grids of panels: a 12-column grid at ≥1024px, single column below.

## Motion

- 150–220ms, `cubic-bezier(0.2, 0.8, 0.2, 1)` (ease-out).
- Price cells flash up/down colour for 600ms when a value changes.
- Rows reveal with a 20ms stagger on first load only. Numbers tween on change.
- Route changes fade content 8px up. Sheets slide from the edge.
- `prefers-reduced-motion`: all of the above become instant.

## States

- **Live:** green dot + source name + age ("Yahoo · 2m").
- **Sample:** amber "Sample data" chip whenever a fallback dataset is shown.
- **Offline / not configured:** a panel-level message naming the missing env var or service
  and what still works without it. Never a blank panel.
