"""Run the firmware logic against the plant model and score it against the targets in docs/MVP_SCOPE.md."""
import json

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from core import BITS, Monitor, ROOT
from plant import HZ, trace

CHARTS = ROOT / "docs/assets/charts"


def run(tr, expected, profile=0):
    t, load, vol, rate = tr
    m = Monitor(profile, expected)
    rows = []
    for i in range(t.size):
        m.sample(load[i], t[i])
        if i % HZ == HZ - 1:
            m.tick(t[i])
            r = m.read()
            rows.append((t[i], vol[i], rate[i], r["volume_ml"], r["rate_ml_h"], r["rate_valid"], r["alarms"],
                         r["minutes_left"]))
    return np.array(rows)


def first(rows, bit, after=0.0):
    hit = rows[(rows[:, 0] >= after) & ((rows[:, 6].astype(int) & bit) > 0)]
    return float(hit[0, 0]) if len(hit) else None


def accuracy():
    rates, out = [10, 20, 50, 100, 150, 250], []
    for rate in rates:
        vol_err, rate_err = [], []
        for seed in range(5):
            rows = run(trace(1800, ml_h=rate, seed=seed, temp_c_per_h=1.0), rate)
            late = rows[rows[:, 0] > 600]
            vol_err.append(np.max(np.abs(late[:, 3] - late[:, 1])))
            ok = late[late[:, 5] > 0]
            rate_err.append(np.percentile(np.abs(ok[:, 4] - ok[:, 2]) / ok[:, 2] * 100, 95) if len(ok) else np.nan)
        valid_rates = [v for v in rate_err if np.isfinite(v)]
        out.append({"rate_ml_h": rate, "volume_err_ml_max": round(float(np.max(vol_err)), 2),
                    "rate_err_pct_p95": round(float(max(valid_rates)), 1) if valid_rates else None})
    return out


def empty_alarm(runs=100):
    rng = np.random.default_rng(1)
    missed, margins, raises = 0, [], 0
    for seed in range(runs):
        rate = float(rng.uniform(20, 250))
        ml0 = 50 + rate * 0.25
        rows = run(trace(int((ml0 / rate) * 3600 * 1.3), ml0=ml0, ml_h=rate, seed=seed, sway_g=rng.uniform(0, 2),
                         knocks_per_h=2), rate)
        on = (rows[:, 6].astype(int) & BITS["nearly_empty"]) > 0
        raises = max(raises, int(on[0]) + int(np.count_nonzero(on[1:] & ~on[:-1])))
        at = first(rows, BITS["nearly_empty"])
        if at is None:
            missed += 1
        else:
            margins.append(float(rows[rows[:, 0] == at][0, 1]))
    return {"runs": runs, "missed": missed, "max_raises_per_bag": raises,
            "true_ml_at_alarm_min": round(min(margins), 1) if margins else None,
            "true_ml_at_alarm_max": round(max(margins), 1) if margins else None}


def blocked():
    out = []
    for rate in (20, 50, 100, 250):
        delays = []
        for seed in range(10):
            rows = run(trace(2400, ml_h=rate, seed=seed, block_at=900), rate)
            at = first(rows, BITS["no_flow"], after=900)
            delays.append(None if at is None else at - 900)
        hit = [d for d in delays if d is not None]
        out.append({"rate_ml_h": rate, "missed": len(delays) - len(hit),
                    "delay_s_median": float(np.median(hit)) if hit else None,
                    "delay_s_max": float(max(hit)) if hit else None})
    return out


def false_alarms(hours=240):
    """Healthy drips with knocks, sway and temperature change. Any no-flow, fast or empty onset is false."""
    watched = BITS["no_flow"] | BITS["fast_flow"] | BITS["nearly_empty"] | BITS["sensor_fault"]
    counts = {k: 0 for k in ("no_flow", "fast_flow", "nearly_empty", "sensor_fault")}
    rng = np.random.default_rng(2)
    for seed in range(hours // 2):
        rate = float(rng.choice([20, 40, 80, 125]))
        rows = run(trace(7200, ml_h=rate, seed=1000 + seed, knocks_per_h=2, sway_g=rng.uniform(0, 1.5),
                         temp_c_per_h=rng.uniform(-1.5, 1.5)), rate)
        flags = rows[:, 6].astype(int) & watched
        rising = flags[1:] & ~flags[:-1]
        for name in counts:
            counts[name] += int(np.count_nonzero(rising & BITS[name]))
    total = sum(counts.values())
    return {"bed_hours": hours, "onsets": counts, "per_bed_per_day": round(total / hours * 24, 2)}


def drift_scan():
    out = []
    for drift in (0, 1, 2, 4):
        errs = []
        for seed in range(5):
            rows = run(trace(2400, ml_h=20, seed=seed, temp_c_per_h=drift), 20)
            ok = rows[(rows[:, 0] > 900) & (rows[:, 5] > 0)]
            if len(ok):
                errs.append(np.percentile(np.abs(ok[:, 4] - ok[:, 2]) / ok[:, 2] * 100, 95))
        out.append({"temp_c_per_h": drift, "rate_err_pct_p95_at_20": round(float(max(errs)), 1) if errs else None})
    return out


def chart():
    rows = run(trace(int(3600 * 2.2), ml0=240, ml_h=120, seed=3, knocks_per_h=2, block_at=None), 120)
    h = rows[:, 0] / 60
    fig, ax = plt.subplots(3, 1, figsize=(10, 7), sharex=True)
    ax[0].plot(h, rows[:, 1], label="true"), ax[0].plot(h, rows[:, 3], label="device", lw=0.8)
    ax[0].set_ylabel("volume (mL)"), ax[0].legend()
    valid = np.where(rows[:, 5] > 0, rows[:, 4], np.nan)
    ax[1].plot(h, rows[:, 2], label="true"), ax[1].plot(h, valid, label="device", lw=0.8)
    ax[1].set_ylabel("rate (mL/h)"), ax[1].set_ylim(0, 200)
    for name in ("nearly_empty", "critical_empty", "disturbed"):
        ax[2].plot(h, (rows[:, 6].astype(int) & BITS[name]) > 0, label=name, lw=1)
    ax[2].set_ylabel("flag"), ax[2].set_xlabel("minutes"), ax[2].legend(loc="upper left")
    fig.suptitle("SIMULATED: one bag from 240 mL at 120 mL/h, with knocks")
    fig.tight_layout()
    fig.savefig(CHARTS / "fig_run.png", dpi=130)
    plt.close(fig)


if __name__ == "__main__":
    CHARTS.mkdir(parents=True, exist_ok=True)
    res = {"simulated": True, "accuracy": accuracy(), "empty_alarm": empty_alarm(), "blocked_line": blocked(),
           "false_alarms": false_alarms(), "drift_scan": drift_scan()}
    out_path = ROOT / "results/accuracy.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(res, indent=2) + "\n", encoding="utf-8")
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.plot([a["rate_ml_h"] for a in res["accuracy"]], [a["rate_err_pct_p95"] for a in res["accuracy"]], "o-")
    ax.axhline(10, color="r", ls="--", label="target (50 mL/h and above)")
    ax.set_xlabel("flow rate (mL/h)"), ax.set_ylabel("rate error, 95th percentile (%)"), ax.legend()
    ax.set_title("SIMULATED rate error after 10 minutes")
    fig.tight_layout(), fig.savefig(CHARTS / "fig_rate_error.png", dpi=130)
    chart()
    print(json.dumps(res))
