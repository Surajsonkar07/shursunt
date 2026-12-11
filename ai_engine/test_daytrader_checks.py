"""Standalone checks for src/daytrader_checks.py — run: py ai_engine/test_daytrader_checks.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from src.daytrader_checks import evaluate_daytrader, enforce_min_stop, risk_reward, size_position

def by_id(r, cid):
    return next(c for c in r["checks"] if c["id"] == cid)

# 1. Clean BUY passes (R:R = 10/5 = 2.0), sizing units = min(1000/5, 25000/100) = 200
r = evaluate_daytrader("Buy", 100, 95, 110, atr=6, vwap=99, last_volume=1500, avg_volume=1000)
assert r["verdict"] == "pass", r
assert r["sizing"]["units"] == 200 and r["sizing"]["max_loss_at_stop"] == 1000

# 2. R:R 1.2 blocks — no bypass
r = evaluate_daytrader("Buy", 100, 95, 106, atr=6, vwap=99)
assert r["verdict"] == "blocked" and by_id(r, "reward_risk_floor")["status"] == "block"

# 3. Tight stop (< 0.5xATR) blocks
r = evaluate_daytrader("Buy", 100, 98.5, 103, atr=6, vwap=99)
assert by_id(r, "stop_distance")["status"] == "block"

# 4. enforce_min_stop widens a noise-tight stop to 0.75xATR
assert enforce_min_stop("Buy", 100, 99.5, 6) == 95.5
assert enforce_min_stop("Sell", 100, 100.5, 6) == 104.5

# 5. Extended chase blocks (3.3xATR from VWAP)
r = evaluate_daytrader("Buy", 100, 95, 110, atr=6, vwap=80)
assert by_id(r, "extended_from_vwap")["status"] == "block"

# 6. Fresh price beyond invalidation, and fresh price killing R:R
r = evaluate_daytrader("Buy", 100, 95, 110, atr=6, vwap=99, fresh_price=94)
assert by_id(r, "fresh_price_recheck")["status"] == "block"
r = evaluate_daytrader("Buy", 100, 95, 110, atr=6, vwap=99, fresh_price=104)
assert by_id(r, "fresh_price_recheck")["status"] == "block"

# 7. HOLD passes with no sizing; real R:R is computed, not hardcoded
r = evaluate_daytrader("Hold", 100, 100, 100, atr=6)
assert r["verdict"] == "pass" and r["sizing"] is None
assert risk_reward("Buy", 100, 95, 107) == 1.4

# 8. Sizing: position cap binds on a tight stop at a high price
s = size_position(1000, 2)
assert s["units"] == 25 and "position cap" in s["binding_limit"]

print("python daytrader_checks: all 8 test groups passed")
