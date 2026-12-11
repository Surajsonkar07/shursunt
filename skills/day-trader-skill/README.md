# day-trader-skill (vendored copy)

Upstream: https://github.com/Jakeschincariol/day-trader-skill
License: MIT (see `LICENSE.upstream`, Copyright (c) 2026 Jake Schincariol)
Upstream commit vendored: `3d0f4ef`

Copied skills (accuracy-relevant subset): trader-entry, trader-risk,
trader-budget, trader-exit, trader-scanner.

Deliberately NOT copied: trader-broker (places orders — ShursunT is
analysis-only, no broker by design), trader-pelosi (US-specific), and the
remaining upstream skills not needed by this terminal.

The rules from these skills are adapted to IST/NSE + crypto in production code:

- TypeScript gate: `src/lib/ml/daytraderChecks.ts`
  (wired in `src/app/api/predict/route.ts`)
- Python mirror: `ai_engine/src/daytrader_checks.py`
  (wired in `ai_engine/src/ensemble.py`)
- Project skill file: `.claude/skills/day-trader/SKILL.md`
- Full mapping: `docs/day-trader-integration.md`
