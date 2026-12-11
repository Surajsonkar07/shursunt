"""
DayTrader gate for the Python engine — mirror of src/lib/ml/daytraderChecks.ts.

Adapted from the open-source day-trader-skill pack (Jakeschincariol/day-trader-skill,
MIT — trader-risk / trader-exit / trader-entry / trader-budget rules; copies in
skills/day-trader-skill/). Python engine is crypto-focused and has no session
window, so the IST entry-window and closed-bar checks live in the TS gate only.
Pure python, no numpy/pandas — unit-testable (ai_engine/test_daytrader_checks.py).
"""

MIN_RR = 1.5
MIN_STOP_ATR = 0.75
TIGHT_STOP_ATR = 0.5
EXTENDED_BLOCK_ATR = 2.5
EXTENDED_WARN_ATR = 1.8
VOLUME_WARN_X = 0.8
SOURCE = "day-trader-skill (MIT) — trader-risk/exit/entry/budget, python mirror"


def _norm(side):
    return str(side or "").upper()


def risk_reward(side, entry, stop, target):
    s = _norm(side)
    risk = (entry - stop) if s == "BUY" else (stop - entry) if s == "SELL" else 0
    reward = (target - entry) if s == "BUY" else (entry - target) if s == "SELL" else 0
    return reward / risk if risk > 0 else 0.0


def enforce_min_stop(side, entry, stop, atr, frac=MIN_STOP_ATR):
    """trader-exit: widen a stop that sits inside 0.75xATR of noise away from entry."""
    s = _norm(side)
    if not atr or atr <= 0:
        return stop
    if s == "BUY":
        return min(stop, entry - atr * frac)
    if s == "SELL":
        return max(stop, entry + atr * frac)
    return stop


def size_position(entry, risk_per_unit, capital=100000, risk_pct=1):
    """trader-budget: units = min(max-loss limit, 25% position cap). Example INR account."""
    risk_amount = capital * risk_pct / 100
    by_risk = int(risk_amount // risk_per_unit) if risk_per_unit > 0 else 0
    by_cap = int((capital * 0.25) // entry) if entry > 0 else 0
    units = max(0, min(by_risk, by_cap))
    if units == 0:
        binding = "max loss: stop too far for Rs.1,000 risk on this account size"
    elif by_risk <= by_cap:
        binding = "max loss per trade"
    else:
        binding = "position cap (25% of capital)"
    return {
        "capital": capital, "risk_pct": risk_pct, "risk_amount": risk_amount,
        "risk_per_unit": round(risk_per_unit, 2), "units": units,
        "position_value": round(units * entry, 2),
        "max_loss_at_stop": round(units * risk_per_unit, 2),
        "binding_limit": binding,
    }


def evaluate_daytrader(side, entry, stop, target, atr, vwap=None, last_volume=None,
                       avg_volume=None, fresh_price=None):
    s = _norm(side)
    checks = []
    if s == "HOLD":
        return {"verdict": "pass", "checks": checks, "block_reasons": [], "sizing": None, "source": SOURCE}

    risk_per_unit = (entry - stop) if s == "BUY" else (stop - entry)
    reward_per_unit = (target - entry) if s == "BUY" else (entry - target)
    rr = reward_per_unit / risk_per_unit if risk_per_unit > 0 else 0.0

    checks.append({
        "id": "stop_required", "label": "Stop / invalidation present",
        "status": "pass" if risk_per_unit > 0 else "block",
        "detail": (f"Invalidation {stop} is {risk_per_unit:.2f} away from entry {entry}."
                   if risk_per_unit > 0 else
                   "No usable stop/invalidation on the correct side of the entry — trader-risk requires one."),
    })

    if risk_per_unit > 0 and atr and atr > 0:
        atr_frac = risk_per_unit / atr
        pct = (risk_per_unit / entry * 100) if entry > 0 else 0
        blocked = atr_frac < TIGHT_STOP_ATR or pct < 0.05
        checks.append({
            "id": "stop_distance", "label": "Stop distance survives noise",
            "status": "block" if blocked else "pass",
            "detail": (f"Stop is only {atr_frac:.2f}xATR ({pct:.3f}% of price) — inside normal wiggle/spread; trader-exit refuses this."
                       if blocked else
                       f"Stop distance {atr_frac:.2f}xATR ({pct:.2f}% of price) >= {TIGHT_STOP_ATR}xATR floor."),
        })
    elif atr and atr > 0:
        checks.append({"id": "stop_distance", "label": "Stop distance survives noise",
                       "status": "warn", "detail": "ATR unavailable — stop-distance check skipped."})

    checks.append({
        "id": "reward_risk_floor", "label": f"Reward:risk >= {MIN_RR}",
        "status": "pass" if rr >= MIN_RR else "block",
        "detail": (f"R:R {rr:.2f} meets the {MIN_RR} floor." if rr >= MIN_RR else
                   f"R:R {rr:.2f} is under the {MIN_RR} floor — trader-risk blocks this regardless of model agreement."),
    })

    if vwap and vwap > 0 and atr and atr > 0:
        ext = ((entry - vwap) / atr) if s == "BUY" else ((vwap - entry) / atr)
        if ext > EXTENDED_BLOCK_ATR:
            status, detail = "block", f"Price is {ext:.1f}xATR from VWAP in the trade direction — extended; wait for a pullback instead of chasing."
        elif ext > EXTENDED_WARN_ATR:
            status, detail = "warn", f"Price is {ext:.1f}xATR from VWAP — getting extended."
        else:
            status, detail = "pass", f"Price is {ext:.1f}xATR from VWAP — not extended."
        checks.append({"id": "extended_from_vwap", "label": "Not chasing an extended move",
                       "status": status, "detail": detail})
    else:
        checks.append({"id": "extended_from_vwap", "label": "Not chasing an extended move",
                       "status": "warn", "detail": "VWAP/ATR unavailable — extension check skipped."})

    if last_volume is not None and avg_volume and avg_volume > 0:
        ratio = last_volume / avg_volume
        checks.append({
            "id": "volume_confirmation", "label": "Volume confirmation",
            "status": "warn" if ratio < VOLUME_WARN_X else "pass",
            "detail": (f"Last bar volume is {ratio:.2f}x the 20-bar average (< {VOLUME_WARN_X}x) — thin conviction."
                       if ratio < VOLUME_WARN_X else
                       f"Last bar volume {ratio:.2f}x the 20-bar average."),
        })
    else:
        checks.append({"id": "volume_confirmation", "label": "Volume confirmation",
                       "status": "warn", "detail": "Volume data unavailable — confirmation check skipped."})

    if fresh_price and fresh_price > 0:
        beyond = (s == "BUY" and fresh_price <= stop) or (s == "SELL" and fresh_price >= stop)
        if beyond:
            checks.append({"id": "fresh_price_recheck", "label": "Fresh-price recheck", "status": "block",
                           "detail": f"Fresh price {fresh_price} is already at/beyond the invalidation {stop} — signal is stale."})
        else:
            eff_entry = max(entry, fresh_price) if s == "BUY" else min(entry, fresh_price)
            eff_rr = risk_reward(s, eff_entry, stop, target)
            checks.append({
                "id": "fresh_price_recheck", "label": "Fresh-price recheck",
                "status": "block" if eff_rr < MIN_RR else "pass",
                "detail": (f"At fresh price {fresh_price}, R:R falls to {eff_rr:.2f} (< {MIN_RR}) — the move it was waiting for has mostly happened."
                           if eff_rr < MIN_RR else
                           f"R:R at fresh price {fresh_price} is {eff_rr:.2f} — still above the floor."),
            })
    else:
        checks.append({"id": "fresh_price_recheck", "label": "Fresh-price recheck", "status": "warn",
                       "detail": "No fresh price supplied — risk measured at the last candle only."})

    blocked = [c for c in checks if c["status"] == "block"]
    return {
        "verdict": "blocked" if blocked else "pass",
        "checks": checks,
        "block_reasons": [f"{c['label']}: {c['detail']}" for c in blocked],
        "sizing": size_position(entry, risk_per_unit) if risk_per_unit > 0 else None,
        "source": SOURCE,
    }
