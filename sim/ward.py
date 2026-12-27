"""A ward of beds for 72 simulated hours (SimPy): bags of different rates, blocked lines, Wi-Fi outages and nurses.

Every alarm decision comes from the firmware code. The timings for nurses and outages are assumptions.
"""
import json

import numpy as np
import simpy

from core import BITS, Monitor, ROOT
from plant import HZ, trace

BEDS, HOURS = 10, 72


def bed(env, rng, stats, wifi):
    while True:
        rate = float(rng.choice([20, 40, 80, 100, 125, 200]))
        ml0 = float(rng.uniform(100, 500))
        expected_s = ml0 / rate * 3600 * 1.1
        block_at = float(rng.uniform(900, expected_s * 0.6)) if rng.random() < 0.15 and expected_s > 3000 else None
        t, load, vol, _ = trace(min(expected_s * 1.3, 6 * 3600), ml0=ml0, ml_h=rate, seed=int(rng.integers(1 << 31)),
                                block_at=block_at, knocks_per_h=1.5, sway_g=rng.uniform(0, 1),
                                temp_c_per_h=rng.uniform(-1, 1))
        m = Monitor(0, rate)
        stats["bags"] += 1
        stats["blocked_lines"] += block_at is not None
        seen = {}
        for i in range(0, t.size):
            m.sample(load[i], t[i])
            if i % HZ != HZ - 1:
                continue
            m.tick(t[i])
            yield env.timeout(1)
            flags = m.read()["alarms"]
            for name in ("nearly_empty", "no_flow", "fast_flow"):
                if flags & BITS[name] and name not in seen:
                    seen[name] = (t[i], env.now, vol[i])
                    stats["on_dashboard_late"] += not wifi[0]
                    if name == "nearly_empty":
                        stats["empty_alarms"] += 1
                    elif name == "no_flow" and block_at is not None and t[i] >= block_at:
                        stats["block_delays_s"].append(t[i] - block_at)
                    else:
                        stats["false_alarms"] += 1
            # A nurse changes the bag or clears the line a few minutes after an alarm.
            if seen and t[i] - min(s[0] for s in seen.values()) > stats["response_s"]:
                break
        if block_at is None and "nearly_empty" not in seen and vol[min(i, vol.size - 1)] < 40:
            stats["missed_empty"] += 1
        if block_at is not None and "no_flow" not in seen and i / HZ > block_at + 900:
            stats["missed_blocks"] += 1
        yield env.timeout(float(rng.uniform(60, 600)))  # changing the bag


def outages(env, rng, stats, wifi):
    while True:
        yield env.timeout(float(rng.exponential(8 * 3600)))
        wifi[0] = False
        stats["wifi_outages"] += 1
        yield env.timeout(float(rng.uniform(60, 900)))
        wifi[0] = True


def main():
    rng = np.random.default_rng(7)
    env, wifi = simpy.Environment(), [True]
    stats = dict(bags=0, empty_alarms=0, blocked_lines=0, block_delays_s=[], missed_empty=0, missed_blocks=0,
                 false_alarms=0, wifi_outages=0, on_dashboard_late=0, response_s=240)
    for _ in range(BEDS):
        env.process(bed(env, np.random.default_rng(rng.integers(1 << 31)), stats, wifi))
    env.process(outages(env, rng, stats, wifi))
    env.run(until=HOURS * 3600)
    delays = stats.pop("block_delays_s")
    stats.pop("response_s")
    res = {"simulated": True, "beds": BEDS, "hours": HOURS, **stats, "blocks_detected": len(delays),
           "block_delay_s_median": round(float(np.median(delays))) if delays else None,
           "false_alarms_per_bed_per_day": round(stats["false_alarms"] / BEDS / HOURS * 24, 3)}
    res = {k: (int(v) if isinstance(v, np.integer) else v) for k, v in res.items()}
    out_path = ROOT / "results/ward.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(res, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(res))


if __name__ == "__main__":
    main()
